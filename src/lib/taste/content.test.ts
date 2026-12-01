import { describe, expect, it } from "vitest";
import { seededRng } from "@/lib/random";
import { buildTasteQuiz, resolveTasteKey, validateTasteSet, type TasteWord } from "./content";

const words: TasteWord[] = [1, 2, 3, 4, 5].map((n) => ({
  id: `w${n}`,
  word: `word${n}`,
  meaning: `뜻${n}`,
  example: `example ${n}`,
  exampleTranslation: `예문 ${n}`,
}));

describe("맛보기 파일 고르기(폴백)", () => {
  const available = new Set(["en/daily/1", "en/daily/2", "en/travel/3"]);

  it("(목적, 레벨) 파일이 있으면 그대로", () => {
    expect(resolveTasteKey(available, "en", "travel", 3)).toEqual({ key: "en/travel/3", fallback: false });
    expect(resolveTasteKey(available, "en", "daily", 2)).toEqual({ key: "en/daily/2", fallback: false });
  });

  it("없으면 같은 레벨 daily", () => {
    expect(resolveTasteKey(available, "en", "business", 2)).toEqual({ key: "en/daily/2", fallback: true });
  });

  it("그것도 없으면 가장 가까운 낮은 레벨 daily", () => {
    expect(resolveTasteKey(available, "en", "exam", 5)).toEqual({ key: "en/daily/2", fallback: true });
    expect(resolveTasteKey(available, "en", "travel", 4)).toEqual({ key: "en/daily/2", fallback: true });
  });

  it("낮은 레벨 daily 도 없으면 null", () => {
    expect(resolveTasteKey(available, "en", "vocab", 0)).toBeNull();
    expect(resolveTasteKey(new Set(), "en", "daily", 3)).toBeNull();
  });
});

describe("맛보기 퀴즈", () => {
  it("단어마다 한 문제, 보기 4개(정답 1개 포함, 중복 없음)", () => {
    const quiz = buildTasteQuiz(words, seededRng(11));
    expect(quiz).toHaveLength(5);
    expect(new Set(quiz.map((q) => q.wordId)).size).toBe(5);
    for (const q of quiz) {
      expect(q.choices).toHaveLength(4);
      expect(new Set(q.choices).size).toBe(4);
      expect(q.choices).toContain(q.answer);
    }
  });
});

describe("맛보기 형식 검사", () => {
  const valid = { lang: "en", purpose: "daily", level: 1, words };

  it("올바른 세트", () => {
    expect(validateTasteSet(valid, "en/daily/1")).toEqual([]);
  });

  it("파일 위치와 내용이 다르면 오류", () => {
    expect(validateTasteSet(valid, "en/travel/1")).not.toEqual([]);
  });

  it("단어 수·빈 칸·뜻 중복 검사", () => {
    expect(validateTasteSet({ ...valid, words: words.slice(0, 4) })).not.toEqual([]);
    const emptyExample = [...words.slice(0, 4), { ...words[4]!, example: "" }];
    expect(validateTasteSet({ ...valid, words: emptyExample })).not.toEqual([]);
    const sameMeaning = [...words.slice(0, 4), { ...words[4]!, meaning: "뜻1" }];
    expect(validateTasteSet({ ...valid, words: sameMeaning })).not.toEqual([]);
  });
});
