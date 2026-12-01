import { describe, expect, it } from "vitest";
import { seededRng } from "@/lib/random";
import type { Level } from "@/lib/onboarding/options";
import {
  buildAnswerPayload,
  buildStudyQuiz,
  parseStartSession,
  parseSubmitResult,
  summarize,
  type DistractorCandidate,
  type StudyWord,
} from "./session";

const word = (n: number, level: Level = 2): StudyWord => ({
  id: `w${n}`,
  word: `word${n}`,
  meaning: `뜻${n}`,
  example: `example ${n}`,
  exampleTranslation: `예문 ${n}`,
  level,
});

const rawWord = (w: StudyWord) => ({
  id: w.id,
  word: w.word,
  meaning: w.meaning,
  example: w.example,
  example_ko: w.exampleTranslation,
  level: w.level,
});

describe("서버 응답 해석", () => {
  it("ok 응답", () => {
    const parsed = parseStartSession({
      status: "ok",
      session_id: "s1",
      resumed: false,
      filled_from_daily: true,
      lang: "en",
      level: 2,
      purpose: "travel",
      words: [rawWord(word(1)), rawWord(word(2))],
      distractors: [{ meaning: "다른 뜻", level: 3 }, { bad: true }],
    });
    expect(parsed?.status).toBe("ok");
    if (parsed?.status !== "ok") return;
    expect(parsed.session.filledFromDaily).toBe(true);
    expect(parsed.session.words[0]?.exampleTranslation).toBe("예문 1");
    expect(parsed.session.distractors).toEqual([{ meaning: "다른 뜻", level: 3 }]);
  });

  it("소진·콘텐츠 없음·설정 없음", () => {
    expect(parseStartSession({ status: "exhausted", lang: "en", level: 2, purpose: "daily" })?.status).toBe(
      "exhausted",
    );
    expect(parseStartSession({ status: "no_content", lang: "en", level: 4, purpose: "exam" })).toEqual({
      status: "no_content",
      lang: "en",
      level: 4,
      purpose: "exam",
    });
    expect(parseStartSession({ status: "no_settings" })).toEqual({ status: "no_settings" });
  });

  it("모르는 형식이면 null", () => {
    expect(parseStartSession(null)).toBeNull();
    expect(parseStartSession({ status: "ok", session_id: "s", lang: "en", level: 2, purpose: "daily" })).toBeNull();
    expect(
      parseStartSession({
        status: "ok",
        session_id: "s",
        lang: "en",
        level: 2,
        purpose: "daily",
        words: [{ id: "x" }],
        distractors: [],
      }),
    ).toBeNull();
    expect(parseStartSession({ status: "weird" })).toBeNull();
  });
});

describe("퀴즈 만들기", () => {
  const words = Array.from({ length: 10 }, (_, i) => word(i + 1));

  it("단어마다 한 문제, 보기 4개, 정답 1개, 중복 없음", () => {
    const quiz = buildStudyQuiz(words, [], seededRng(5));
    expect(quiz).toHaveLength(10);
    expect(new Set(quiz.map((q) => q.wordId)).size).toBe(10);
    for (const q of quiz) {
      expect(q.choices).toHaveLength(4);
      expect(new Set(q.choices).size).toBe(4);
      expect(q.choices.filter((c) => c === q.answer)).toHaveLength(1);
    }
  });

  it("오답 보기는 같은 레벨 먼저, 모자라면 가까운 레벨", () => {
    // 세션 2개뿐(Lv2) → 같은 레벨 오답 1개 + 후보 중 Lv3(가까움) 2개, Lv5(먼)는 안 씀
    const two = [word(1), word(2)];
    const pool: DistractorCandidate[] = [
      { meaning: "먼5a", level: 5 },
      { meaning: "가까운3a", level: 3 },
      { meaning: "가까운1a", level: 1 },
      { meaning: "먼5b", level: 5 },
    ];
    const quiz = buildStudyQuiz(two, pool, seededRng(9));
    for (const q of quiz) {
      const wrong = q.choices.filter((c) => c !== q.answer);
      expect(wrong).toHaveLength(3);
      expect(wrong.some((c) => c.startsWith("뜻"))).toBe(true);
      expect(wrong.some((c) => c.startsWith("먼"))).toBe(false);
    }
  });

  it("정답과 같은 뜻의 후보는 쓰지 않는다", () => {
    const pool: DistractorCandidate[] = [{ meaning: "뜻1", level: 2 }];
    const quiz = buildStudyQuiz([word(1), word(2), word(3), word(4)], pool, seededRng(2));
    const q1 = quiz.find((q) => q.wordId === "w1")!;
    expect(q1.choices.filter((c) => c === "뜻1")).toHaveLength(1);
  });

  it("후보가 모자라면 보기를 줄인다(최소 정답 + 있는 만큼)", () => {
    const quiz = buildStudyQuiz([word(1), word(2)], [], seededRng(1));
    expect(quiz[0]?.choices).toHaveLength(2);
  });
});

describe("정오답 집계·제출", () => {
  const words = [word(1), word(2), word(3)];
  const records = [
    { wordId: "w2", correct: true },
    { wordId: "w1", correct: false },
    { wordId: "w3", correct: true },
  ];

  it("집계", () => {
    expect(summarize(records)).toEqual({ total: 3, correct: 2, wrongWordIds: ["w1"] });
  });

  it("세션 단어마다 정확히 한 번 답했을 때만 제출 데이터", () => {
    expect(buildAnswerPayload(words, records)).toEqual([
      { word_id: "w2", is_correct: true },
      { word_id: "w1", is_correct: false },
      { word_id: "w3", is_correct: true },
    ]);
    expect(buildAnswerPayload(words, records.slice(0, 2))).toBeNull();
    expect(buildAnswerPayload(words, [...records.slice(0, 2), { wordId: "w1", correct: true }])).toBeNull();
    expect(buildAnswerPayload(words, [...records.slice(0, 2), { wordId: "zz", correct: true }])).toBeNull();
  });

  it("제출 응답 해석", () => {
    expect(parseSubmitResult({ status: "ok", correct: 2, total: 3 })).toEqual({ status: "ok", correct: 2, total: 3 });
    expect(parseSubmitResult({ status: "already_submitted" })).toEqual({ status: "already_submitted" });
    expect(parseSubmitResult({ status: "ok" })).toBeNull();
  });
});
