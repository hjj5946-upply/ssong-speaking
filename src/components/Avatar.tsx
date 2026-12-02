import { avatarLook, type AvatarKey, type AvatarShape } from "@/lib/profile/profile";

// 프로필 아바타 12종 (색 4 x 모양 3). 직접 그린 단순 도형이고 외부 이미지·라이선스가 없다.
// 색은 CSS 클래스(.avatar-c-*)의 디자인 토큰 변수로만 들어온다 → SVG 안에 hex 가 없고 테마가 바뀌면 함께 바뀐다.
//   --avatar-bg: 바탕(토큰 색을 surface 와 섞은 연한 면)
//   --avatar-fg: 도형·눈·입(토큰 색을 text 와 섞은 진한 선) → 라이트·다크 모두에서 대비가 난다
// 얼굴은 점 두 개(눈)와 짧은 호(입)뿐이다. 특정 캐릭터를 떠올리게 하는 요소는 넣지 않는다.

export type AvatarSize = "sm" | "md" | "lg";

const PX: Record<AvatarSize, number> = { sm: 28, md: 48, lg: 72 };

// viewBox 0 0 48 48 기준. 모양마다 바깥 윤곽만 다르고 얼굴 위치는 같다.
const OUTLINE: Record<AvatarShape, string> = {
  // 동그라미
  round: "M24 4a20 20 0 1 0 0 40 20 20 0 1 0 0-40z",
  // 네모 (모서리를 크게 둥글린 사각형)
  square: "M14 5h20a9 9 0 0 1 9 9v20a9 9 0 0 1-9 9H14a9 9 0 0 1-9-9V14a9 9 0 0 1 9-9z",
  // 물방울 (위는 둥글고 아래가 모인 모양)
  drop: "M24 4c9 7 17 14 17 23a17 17 0 0 1-34 0C7 18 15 11 24 4z",
};

export function Avatar({
  avatarKey,
  size = "md",
  title,
}: {
  avatarKey: AvatarKey;
  size?: AvatarSize;
  /** 읽어 줄 이름. 없으면 "노랑 동그라미 아바타" 처럼 색·모양으로 만든다 */
  title?: string;
}) {
  const look = avatarLook(avatarKey);
  const px = PX[size];
  const label = title ?? `${look.label} 아바타`;
  return (
    <svg
      className={`avatar avatar-${size} avatar-c-${look.color}`}
      width={px}
      height={px}
      viewBox="0 0 48 48"
      role="img"
      aria-label={label}
      focusable="false"
    >
      <path d={OUTLINE[look.shape]} fill="var(--avatar-bg)" stroke="var(--avatar-fg)" strokeWidth="2.5" />
      {/* 눈: 점 두 개 */}
      <circle cx="18" cy="23" r="2.4" fill="var(--avatar-fg)" />
      <circle cx="30" cy="23" r="2.4" fill="var(--avatar-fg)" />
      {/* 입: 짧은 호 */}
      <path
        d="M19 31c1.8 2 8.2 2 10 0"
        fill="none"
        stroke="var(--avatar-fg)"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
