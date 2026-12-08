import { BADGE_META, badgeLook, type BadgeKey, type BadgeShape } from "@/lib/badges/badges";

// 업적 배지 아이콘 28종. 직접 그린 단순 도형이고 외부 이미지·라이선스가 없다.
// 바깥 모양 = 카테고리(8종, 아바타의 동그라미·네모·물방울과 겹치지 않는 모양), 안쪽 = 큰 기호(숫자 등) + 작은 글자.
// 모양·기호·작은 글자 조합이 28개 모두 다르므로 색 없이도 구분된다. 색은 CSS 클래스(.badge-c-*)의 디자인 토큰으로만 들어온다.
// 잠긴 배지는 바탕을 진행 막대 색으로 두고 윤곽선을 점선으로 그린다(색만으로 잠김을 알리지 않는다).

export type BadgeIconSize = "xs" | "sm" | "md" | "lg";

const PX: Record<BadgeIconSize, number> = { xs: 20, sm: 28, md: 48, lg: 64 };

/** 중심(24,24) 둘레에 바깥·안쪽 반지름을 번갈아 찍은 별 모양 */
function starPath(points: number, outer: number, inner: number): string {
  const parts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    parts.push(`${(24 + r * Math.cos(a)).toFixed(2)} ${(24 + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${parts.join("L")}Z`;
}

/** 둘레에 작은 반원 n 개를 붙인 꽃잎 테두리 */
function scallopPath(n: number, r: number, bump: number): string {
  const pt = (i: number) => {
    const a = (2 * Math.PI * i) / n - Math.PI / 2;
    return `${(24 + r * Math.cos(a)).toFixed(2)} ${(24 + r * Math.sin(a)).toFixed(2)}`;
  };
  let d = `M${pt(0)}`;
  for (let i = 1; i <= n; i++) d += `A${bump} ${bump} 0 0 1 ${pt(i)}`;
  return `${d}Z`;
}

// viewBox 0 0 48 48 기준 바깥 윤곽
const OUTLINE: Record<BadgeShape, string> = {
  hexagon: "M24 3L42 13.5V34.5L24 45L6 34.5V13.5Z",
  shield: "M24 3L41 9V23C41 33 33.5 40.5 24 45C14.5 40.5 7 33 7 23V9Z",
  diamond: "M24 2L46 24L24 46L2 24Z",
  octagon: "M16 3H32L45 16V32L32 45H16L3 32V16Z",
  pentagon: "M24 3L45 18.5L37 44H11L3 18.5Z",
  bookmark: "M9 3H39V45L24 36L9 45Z",
  burst: starPath(8, 22, 17),
  scallop: scallopPath(12, 18.5, 5.2),
};

// 기호 길이에 따라 글자 크기를 줄인다 (4글자 "1000" 까지 윤곽 안에 들어가게)
const GLYPH_SIZE = [0, 18, 16, 13, 11];

export function BadgeIcon({
  badgeKey,
  size = "md",
  locked = false,
  title,
  decorative = false,
}: {
  badgeKey: BadgeKey;
  size?: BadgeIconSize;
  locked?: boolean;
  /** 읽어 줄 이름. 없으면 "사흘 연속 배지" (잠겼으면 "(잠김)" 을 붙인다) */
  title?: string;
  /** 옆에 이름 글자가 이미 있으면 true → 화면 읽기에서 숨긴다 */
  decorative?: boolean;
}) {
  const look = badgeLook(badgeKey);
  const px = PX[size];
  const label = title ?? `${BADGE_META[badgeKey].name} 배지${locked ? " (잠김)" : ""}`;
  const glyphSize = GLYPH_SIZE[Math.min(look.glyph.length, 4)] ?? 11;
  const a11y = decorative ? { "aria-hidden": true as const } : { role: "img", "aria-label": label };
  return (
    <svg
      className={`badge-icon badge-icon-${size} badge-c-${look.tone}${locked ? " is-locked" : ""}`}
      width={px}
      height={px}
      viewBox="0 0 48 48"
      focusable="false"
      data-shape={look.shape}
      {...a11y}
    >
      <path
        d={OUTLINE[look.shape]}
        fill="var(--badge-bg)"
        stroke="var(--badge-fg)"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeDasharray={locked ? "4 3" : undefined}
      />
      <text
        x="24"
        y={look.shape === "bookmark" ? 21 : 23}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={glyphSize}
        fontWeight="700"
        fill="var(--badge-fg)"
        className="badge-icon-text"
      >
        {look.glyph}
      </text>
      <text
        x="24"
        y={look.shape === "bookmark" ? 31 : 34}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="7"
        fill="var(--badge-fg)"
        className="badge-icon-text"
      >
        {look.sub}
      </text>
    </svg>
  );
}
