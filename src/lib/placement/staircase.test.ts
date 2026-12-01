import { describe, expect, it } from "vitest";
import type { Level } from "@/lib/onboarding/options";
import { clampLevel, createStaircase, type PlacementAnswer } from "./staircase";

// 정답 여부 목록대로 끝까지 풀었을 때의 기록
function run(pattern: readonly boolean[]): PlacementAnswer[] {
  const algo = createStaircase();
  const history: PlacementAnswer[] = [];
  for (const correct of pattern) {
    const level = algo.nextLevel(history);
    if (level === null) break;
    history.push({ level, correct });
  }
  return history;
}

const levels = (history: PlacementAnswer[]) => history.map((a) => a.level);

describe("계단식 레벨 테스트", () => {
  const algo = createStaircase();

  it("8문항, 시작 Lv2", () => {
    expect(algo.totalQuestions).toBe(8);
    expect(algo.nextLevel([])).toBe(2);
  });

  it("전부 정답 → Lv5 (5에서 더 올라가지 않음)", () => {
    const history = run(Array(8).fill(true));
    expect(levels(history)).toEqual([2, 3, 4, 5, 5, 5, 5, 5]);
    expect(algo.result(history)).toBe(5);
  });

  it("전부 오답(모르겠어요 포함) → Lv0 (0 아래로 내려가지 않음)", () => {
    const history = run(Array(8).fill(false));
    expect(levels(history)).toEqual([2, 1, 0, 0, 0, 0, 0, 0]);
    expect(algo.result(history)).toBe(0);
  });

  it("정답·오답이 번갈아 나오면 시작 근처에 머문다", () => {
    const history = run([true, false, true, false, true, false, true, false]);
    expect(levels(history)).toEqual([2, 3, 2, 3, 2, 3, 2, 3]);
    // 마지막 4문항 [2,3,2,3] 평균 2.5 → 내림 2
    expect(algo.result(history)).toBe(2);
  });

  it("결과는 마지막 4문항 출제 레벨 평균의 내림", () => {
    const history = run([true, true, true, false, false, false, false, false]);
    expect(levels(history)).toEqual([2, 3, 4, 5, 4, 3, 2, 1]);
    // 끝 4문항 [4,3,2,1] 평균 2.5 → 내림 2
    expect(algo.result(history)).toBe(2);
  });

  it("앞부분 성적은 결과에 들어가지 않는다", () => {
    // 출제 [2,1,0,1,2,3,4,5] → 끝 4개 [2,3,4,5] 평균 3.5 → 3
    const history = run([false, false, true, true, true, true, true, true]);
    expect(levels(history)).toEqual([2, 1, 0, 1, 2, 3, 4, 5]);
    expect(algo.result(history)).toBe(3);
  });

  it("8문항을 다 풀면 다음 문항이 없다", () => {
    const history = run(Array(8).fill(true));
    expect(history).toHaveLength(8);
    expect(algo.nextLevel(history)).toBeNull();
  });

  it("옵션으로 시작 레벨·문항 수·결과 창을 바꿀 수 있다 (교체 가능)", () => {
    const custom = createStaircase({ totalQuestions: 3, startLevel: 0, resultWindow: 2 });
    const history: PlacementAnswer[] = [];
    for (let i = 0; i < 5; i += 1) {
      const level = custom.nextLevel(history);
      if (level === null) break;
      history.push({ level, correct: true });
    }
    expect(levels(history)).toEqual([0, 1, 2]);
    expect(custom.result(history)).toBe(1);
  });

  it("범위 고정", () => {
    expect(clampLevel(-3)).toBe(0);
    expect(clampLevel(9)).toBe(5);
    expect(clampLevel(3.7)).toBe(3 as Level);
  });
});
