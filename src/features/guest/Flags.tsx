import type { CSSProperties } from "react";
import type { LangId } from "@/lib/onboarding/options";

// 국기 아이콘. 윈도우에서는 국기 이모지가 글자(US, JP)로 보이므로 직접 그린 인라인 SVG 를 쓴다.
// 비율은 셋 다 3:2 로 맞춘 단순화 도형. 색은 --flag-* 전용 토큰만 쓴다(테마와 무관하게 고정).

const fill = (token: string): CSSProperties => ({ fill: `var(${token})` });

function FlagUS() {
  const stripe = 20 / 13;
  const cantonHeight = stripe * 7;
  // 별 50개 대신 작은 점 격자(작은 크기에서 형태만 전달)
  const stars: { x: number; y: number }[] = [];
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 6; col += 1) {
      stars.push({ x: 1.2 + col * 1.9, y: 1.2 + row * 2.1 });
    }
  }
  return (
    <>
      <rect width="30" height="20" style={fill("--flag-white")} />
      {Array.from({ length: 7 }, (_, i) => (
        <rect key={i} y={i * 2 * stripe} width="30" height={stripe} style={fill("--flag-us-red")} />
      ))}
      <rect width="12" height={cantonHeight} style={fill("--flag-us-blue")} />
      {stars.map((star) => (
        <circle key={`${star.x}-${star.y}`} cx={star.x} cy={star.y} r="0.45" style={fill("--flag-white")} />
      ))}
    </>
  );
}

function FlagJP() {
  return (
    <>
      <rect width="30" height="20" style={fill("--flag-white")} />
      <circle cx="15" cy="10" r="6" style={fill("--flag-jp-red")} />
    </>
  );
}

// 괘: 막대 세 줄. true = 이어진 막대, false = 끊어진 막대
type Trigram = readonly [boolean, boolean, boolean];

function TrigramBars({ bars, x, y, angle }: { bars: Trigram; x: number; y: number; angle: number }) {
  const length = 5;
  const thickness = 0.8;
  const gap = 0.45;
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`} style={fill("--flag-black")}>
      {bars.map((solid, i) => {
        const top = (i - 1) * (thickness + gap) - thickness / 2;
        if (solid) return <rect key={i} x={-length / 2} y={top} width={length} height={thickness} />;
        const half = (length - gap) / 2;
        return (
          <g key={i}>
            <rect x={-length / 2} y={top} width={half} height={thickness} />
            <rect x={gap / 2} y={top} width={half} height={thickness} />
          </g>
        );
      })}
    </g>
  );
}

function FlagKR() {
  // 대각선 기울기(3:2) = atan(2/3) ≈ 33.69°
  const tilt = 33.69;
  return (
    <>
      <rect width="30" height="20" style={fill("--flag-white")} />
      <g transform={`rotate(${tilt} 15 10)`}>
        <circle cx="15" cy="10" r="5" style={fill("--flag-kr-blue")} />
        <path d="M10 10 A5 5 0 0 1 20 10 A2.5 2.5 0 0 0 15 10 A2.5 2.5 0 0 1 10 10 Z" style={fill("--flag-kr-red")} />
      </g>
      {/* 건(왼쪽 위) · 곤(오른쪽 아래) · 감(오른쪽 위) · 리(왼쪽 아래) */}
      <TrigramBars bars={[true, true, true]} x={5.7} y={3.8} angle={-56.31} />
      <TrigramBars bars={[false, false, false]} x={24.3} y={16.2} angle={-56.31} />
      <TrigramBars bars={[false, true, false]} x={24.3} y={3.8} angle={56.31} />
      <TrigramBars bars={[true, false, true]} x={5.7} y={16.2} angle={56.31} />
    </>
  );
}

const FLAGS: Record<LangId, () => React.JSX.Element> = { en: FlagUS, ja: FlagJP, ko: FlagKR };

export function FlagIcon({ lang, size = 40 }: { lang: LangId; size?: number }) {
  const Flag = FLAGS[lang];
  return (
    <svg
      className="flag"
      width={size}
      height={(size * 2) / 3}
      viewBox="0 0 30 20"
      aria-hidden="true"
      focusable="false"
    >
      <Flag />
    </svg>
  );
}
