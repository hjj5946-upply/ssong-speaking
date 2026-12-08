// 아바타 색 대비 확인: tokens.css·globals.css 에 적힌 값을 그대로 읽어 라이트·다크 두 테마에서 계산한다.
// CSS 가 단일 출처이므로 비율이나 토큰 색을 바꾸면 이 테스트가 바로 잡는다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const STYLES = join(process.cwd(), "src", "styles");
// Windows 작업 사본은 CRLF 라서(CLAUDE.md 9절) 여러 줄을 비교하는 검증이 줄끝에 걸리지 않게 LF 로 맞춰 읽는다
const read = (name: string) => readFileSync(join(STYLES, name), "utf8").replace(/\r\n/g, "\n");
const tokensCss = read("tokens.css");
const globalsCss = read("globals.css");

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

/** color-mix(in srgb, A p%, B) 과 같은 계산 (둘 다 불투명할 때) */
function mix(a: Rgb, percent: number, b: Rgb): Rgb {
  const p = percent / 100;
  return a.map((v, i) => Math.round(v * p + (b[i] as number) * (1 - p))) as Rgb;
}

function relativeLuminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(x: Rgb, y: Rgb): number {
  const a = relativeLuminance(x);
  const b = relativeLuminance(y);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** tokens.css 의 한 블록(:root 또는 [data-theme="dark"])에서 토큰 hex 를 읽는다 */
function themeHexes(selector: string): Record<string, string> {
  const start = tokensCss.indexOf(selector);
  expect(start, `${selector} 블록이 없어요`).toBeGreaterThanOrEqual(0);
  const block = tokensCss.slice(start, tokensCss.indexOf("}", start));
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/(--color-[a-z-]+):\s*(#[0-9a-fA-F]{6})/g)) {
    out[m[1] as string] = (m[2] as string).toLowerCase();
  }
  return out;
}

/** globals.css 의 .avatar 블록에서 혼합 비율을 읽는다 */
function avatarMixPercents(): { bg: number; fg: number } {
  const start = globalsCss.indexOf(".avatar {");
  expect(start, ".avatar 블록이 없어요").toBeGreaterThanOrEqual(0);
  const block = globalsCss.slice(start, globalsCss.indexOf("}", start));
  const read = (name: string) => {
    const m = new RegExp(`${name}:\\s*color-mix\\(in srgb, var\\(--avatar-hue\\) (\\d+)%`).exec(block);
    expect(m, `${name} 선언이 없어요`).not.toBeNull();
    return Number((m as RegExpExecArray)[1]);
  };
  return { bg: read("--avatar-bg"), fg: read("--avatar-fg") };
}

/** tokens.css 의 아바타 색 4종 정의를 그대로 따라 계산한다 */
function avatarHues(t: Record<string, string>): Record<string, Rgb> {
  const token = (name: string) => {
    const hex = t[name];
    expect(hex, `${name} 이 없어요`).toBeTruthy();
    return hexToRgb(hex as string);
  };
  return {
    lemon: token("--color-brand"),
    violet: token("--color-accent"),
    tangerine: token("--color-streak-icon"),
    // --color-avatar-rose: color-mix(in srgb, var(--color-wrong) 60%, var(--color-accent))
    rose: mix(token("--color-wrong"), 60, token("--color-accent")),
  };
}

const THEMES = {
  라이트: themeHexes(":root,"),
  다크: themeHexes('[data-theme="dark"]'),
};

describe("아바타 색 대비", () => {
  it("tokens.css 에 아바타 색 4종이 선언되어 있다", () => {
    for (const name of ["lemon", "violet", "tangerine", "rose"]) {
      expect(tokensCss).toContain(`--color-avatar-${name}:`);
    }
  });

  it("초록(연두) 계열 토큰은 아바타에 쓰지 않는다", () => {
    const start = tokensCss.indexOf("--color-avatar-lemon");
    const block = tokensCss.slice(start, tokensCss.indexOf("}", start));
    expect(block).not.toContain("--color-correct");
  });

  it("globals.css 의 아바타 선언에는 hex 가 없다 (토큰 변수만)", () => {
    const start = globalsCss.indexOf(".avatar {");
    const block = globalsCss.slice(start, globalsCss.indexOf("}", start));
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  for (const [themeName, theme] of Object.entries(THEMES)) {
    it(`${themeName}: 4색 모두 선:바탕 >= 3:1, 윤곽선:카드·화면 배경 >= 3:1`, () => {
      const { bg: bgP, fg: fgP } = avatarMixPercents();
      const surface = hexToRgb(theme["--color-surface"] as string);
      const page = hexToRgb(theme["--color-bg"] as string);
      const text = hexToRgb(theme["--color-text"] as string);

      for (const [name, hue] of Object.entries(avatarHues(theme))) {
        const avatarBg = mix(hue, bgP, surface);
        const avatarFg = mix(hue, fgP, text);
        // 눈·입이 아바타 바탕 위에서 읽힌다
        expect(contrast(avatarFg, avatarBg), `${themeName}/${name} 선:바탕`).toBeGreaterThanOrEqual(3);
        // 윤곽선이 카드·화면 배경 위에서 읽힌다 (= 실루엣이 보인다)
        expect(contrast(avatarFg, surface), `${themeName}/${name} 윤곽선:카드`).toBeGreaterThanOrEqual(3);
        expect(contrast(avatarFg, page), `${themeName}/${name} 윤곽선:화면`).toBeGreaterThanOrEqual(3);
      }
    });
  }

  it("4색의 바탕이 서로 구별된다 (같은 모양이어도 색으로 알아볼 수 있다)", () => {
    const { bg: bgP } = avatarMixPercents();
    for (const [themeName, theme] of Object.entries(THEMES)) {
      const surface = hexToRgb(theme["--color-surface"] as string);
      const backgrounds = Object.values(avatarHues(theme)).map((hue) => mix(hue, bgP, surface).join(","));
      expect(new Set(backgrounds).size, themeName).toBe(4);
    }
  });
});

describe("배지 색 (M10-B)", () => {
  it("획득 배지는 아바타와 같은 혼합 비율이라 위 대비 검증이 그대로 적용된다", () => {
    const start = globalsCss.indexOf(".badge-icon {");
    expect(start, ".badge-icon 블록이 없어요").toBeGreaterThanOrEqual(0);
    const block = globalsCss.slice(start, globalsCss.indexOf("}", start));
    const { bg, fg } = avatarMixPercents();
    expect(block).toContain(`--badge-bg: color-mix(in srgb, var(--badge-hue) ${bg}%, var(--color-surface))`);
    expect(block).toContain(`--badge-fg: color-mix(in srgb, var(--badge-hue) ${fg}%, var(--color-text))`);
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    for (const tone of ["lemon", "violet", "tangerine", "rose"]) {
      expect(globalsCss).toContain(`.badge-c-${tone} {
  --badge-hue: var(--color-avatar-${tone});`);
    }
  });

  for (const [themeName, theme] of Object.entries(THEMES)) {
    it(`${themeName}: 잠긴 배지 글자(흐린 글자색)가 바탕(진행 막대 색) 위에서 3:1 이상`, () => {
      const fg = hexToRgb(theme["--color-text-muted"] as string);
      const bg = hexToRgb(theme["--color-track"] as string);
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
    });
  }
});
