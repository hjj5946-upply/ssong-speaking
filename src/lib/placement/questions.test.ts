import { describe, expect, it } from "vitest";
import { seededRng } from "@/lib/random";
import { LEVELS } from "@/lib/onboarding/options";
import { createStaircase, type PlacementAnswer } from "./staircase";
import {
  buildChoices,
  MIN_QUESTIONS_PER_LEVEL,
  pickQuestion,
  validatePlacementBank,
  type PlacementBank,
} from "./questions";

// 레벨마다 perLevel 문항짜리 풀. 기본 3개는 형식 검사 최소보다 작은 풀(반복·보기 채우기 확인용)
function smallBank(perLevel = 3): PlacementBank {
  return {
    lang: "en",
    questions: LEVELS.flatMap((level) =>
      Array.from({ length: perLevel }, (_, i) => i + 1).map((n) => ({ id: `q${level}-${n}`, level, word: `w${level}-${n}`, meaning: `뜻${level}-${n}` })),
    ),
  };
}

describe("문항 출제", () => {
  it("같은 레벨에서 안 낸 문항을 먼저 고른다", () => {
    const bank = smallBank();
    const rng = seededRng(1);
    const used = new Set<string>();
    for (let i = 0; i < 3; i += 1) {
      const q = pickQuestion(bank, 2, used, rng);
      expect(q?.level).toBe(2);
      expect(used.has(q!.id)).toBe(false);
      used.add(q!.id);
    }
    // 다 냈으면 같은 레벨에서 다시 낸다
    expect(pickQuestion(bank, 2, used, rng)?.level).toBe(2);
  });

  it("보기는 4개, 정답 1개 포함, 중복 없음", () => {
    const bank = smallBank();
    const rng = seededRng(7);
    for (const question of bank.questions) {
      const choices = buildChoices(bank, question, rng);
      expect(choices).toHaveLength(4);
      expect(new Set(choices).size).toBe(4);
      expect(choices.filter((c) => c === question.meaning)).toHaveLength(1);
    }
  });

  it("오답은 같은 레벨에서 먼저, 모자라면 가까운 레벨에서", () => {
    const bank = smallBank();
    const question = bank.questions.find((q) => q.id === "q0-1")!;
    const choices = buildChoices(bank, question, seededRng(3));
    const levelOf = (meaning: string) => bank.questions.find((q) => q.meaning === meaning)!.level;
    const distractorLevels = choices
      .filter((c) => c !== question.meaning)
      .map(levelOf)
      .sort();
    // Lv0 의 나머지 2개 + Lv1 에서 1개
    expect(distractorLevels).toEqual([0, 0, 1]);
  });

  it("형식 검사: 레벨별 최소 문항 수, 중복 id", () => {
    expect(validatePlacementBank(smallBank(MIN_QUESTIONS_PER_LEVEL))).toEqual([]);
    expect(validatePlacementBank(smallBank(MIN_QUESTIONS_PER_LEVEL - 1)).length).toBeGreaterThan(0);
    const broken = smallBank(MIN_QUESTIONS_PER_LEVEL);
    broken.questions = broken.questions.filter((q) => q.level !== 4);
    broken.questions.push({ ...broken.questions[0]! });
    const errors = validatePlacementBank(broken);
    expect(errors.some((e) => e.includes("Lv4"))).toBe(true);
    expect(errors.some((e) => e.includes("중복"))).toBe(true);
  });
});

describe("레벨 테스트 전체 흐름", () => {
  it("레벨당 최소 문항 수면, 전부 오답이어도 같은 문항이 다시 나오지 않는다", () => {
    const bank = smallBank(MIN_QUESTIONS_PER_LEVEL);
    for (let seed = 1; seed <= 20; seed += 1) {
      const rng = seededRng(seed);
      const algo = createStaircase();
      const history: PlacementAnswer[] = [];
      const used = new Set<string>();
      for (let level = algo.nextLevel(history); level !== null; level = algo.nextLevel(history)) {
        const q = pickQuestion(bank, level, used, rng)!;
        expect(used.has(q.id)).toBe(false);
        used.add(q.id);
        history.push({ level, correct: false });
      }
      expect(used.size).toBe(algo.totalQuestions);
    }
  });
});
