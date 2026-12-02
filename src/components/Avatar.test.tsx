// 아바타 12종이 모두 그려지는지 (react-dom/server 로 문자열 렌더. 새 의존성 없음, DOM 없이 돌아간다)
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AVATAR_KEYS, AVATAR_LOOKS, avatarLook } from "@/lib/profile/profile";
import { Avatar } from "./Avatar";

const html = (key: (typeof AVATAR_KEYS)[number], size?: "sm" | "md" | "lg", title?: string) =>
  renderToStaticMarkup(<Avatar avatarKey={key} size={size} title={title} />);

describe("아바타 컴포넌트", () => {
  it("12종이 모두 svg 로 그려지고 접근성 라벨이 붙는다", () => {
    for (const look of AVATAR_LOOKS) {
      const markup = html(look.key);
      expect(markup, look.key).toContain("<svg");
      expect(markup, look.key).toContain(`aria-label="${look.label} 아바타"`);
      expect(markup, look.key).toContain('role="img"');
      expect(markup, look.key).toContain(`avatar-c-${look.color}`);
      // 바깥 윤곽 + 눈 2개 + 입
      expect((markup.match(/<path/g) ?? []), look.key).toHaveLength(2);
      expect((markup.match(/<circle/g) ?? []), look.key).toHaveLength(2);
    }
  });

  it("모양 3종의 윤곽 path 가 서로 다르다 (같은 색 a01·a02·a03)", () => {
    const outlines = ["a01", "a02", "a03"].map((key) => {
      const markup = html(key as (typeof AVATAR_KEYS)[number]);
      return /<path d="([^"]+)"/.exec(markup)?.[1] ?? "";
    });
    expect(new Set(outlines).size).toBe(3);
    for (const d of outlines) expect(d.length).toBeGreaterThan(0);
  });

  it("색 4종의 클래스가 서로 다르다 (같은 모양 a01·a04·a07·a10)", () => {
    const classes = ["a01", "a04", "a07", "a10"].map((key) => avatarLook(key as (typeof AVATAR_KEYS)[number]).color);
    expect(new Set(classes).size).toBe(4);
    // 같은 모양이면 윤곽 path 는 같다
    const outlines = ["a01", "a04", "a07", "a10"].map(
      (key) => /<path d="([^"]+)"/.exec(html(key as (typeof AVATAR_KEYS)[number]))?.[1],
    );
    expect(new Set(outlines).size).toBe(1);
  });

  it("색은 CSS 변수로만 들어간다 (SVG 안에 hex·연두색 없음)", () => {
    for (const key of AVATAR_KEYS) {
      const markup = html(key);
      expect(markup, key).not.toMatch(/#[0-9a-fA-F]{3,8}/);
      expect(markup, key).not.toMatch(/rgb|hsl|green|lime|chartreuse/i);
      expect(markup, key).toContain("var(--avatar-bg)");
      expect(markup, key).toContain("var(--avatar-fg)");
    }
  });

  it("크기 3단계: 작게 28 / 중간 48 / 크게 72, 클래스도 함께 붙는다", () => {
    expect(html("a01", "sm")).toContain('width="28"');
    expect(html("a01", "sm")).toContain("avatar-sm");
    expect(html("a01", "md")).toContain('width="48"');
    expect(html("a01", "lg")).toContain('width="72"');
    expect(html("a01", "lg")).toContain('height="72"');
    // 기본값은 중간
    expect(html("a01")).toContain('width="48"');
    // viewBox 는 크기와 무관하게 같다
    expect(html("a01", "sm")).toContain('viewBox="0 0 48 48"');
  });

  it("title 을 주면 그 이름으로 읽어 준다 (랭킹 줄의 \"닉네임 아바타\")", () => {
    expect(html("a05", "sm", "쏭이 아바타")).toContain('aria-label="쏭이 아바타"');
  });
});
