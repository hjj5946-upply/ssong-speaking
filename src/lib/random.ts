// 0 이상 1 미만의 난수를 돌려주는 함수. 테스트에서는 고정된 값을 넣는다.
export type Rng = () => number;

export const defaultRng: Rng = () => Math.random();

// Fisher–Yates 섞기 (원본은 바꾸지 않는다)
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const a = result[i] as T;
    result[i] = result[j] as T;
    result[j] = a;
  }
  return result;
}

// 시드로 재현 가능한 난수 (mulberry32). 테스트용.
export function seededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
