import { describe, expect, it } from "vitest";
import type { Level } from "@/lib/onboarding/options";
import { splitBlank } from "./display";
import {
  buildAnswerPayload,
  knownAnswerIndex,
  parseStartSession,
  parseSubmitResult,
  type QuizQuestion,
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

type MeaningQuestion = Extract<QuizQuestion, { type: "meaning_choice" }>;

const question = (n: number, choices = [`뜻${n}`, "다른1", "다른2", "다른3"]): MeaningQuestion => ({
  wordId: `w${n}`,
  type: "meaning_choice",
  word: `word${n}`,
  choices,
});

// 퀴즈 유형 추가 이전 서버 형식(type 없음)
const rawQuestion = (q: MeaningQuestion) => ({ word_id: q.wordId, word: q.word, choices: q.choices });

const base = { session_id: "s1", resumed: false, filled_from_daily: false, lang: "en", level: 2, purpose: "daily" };

describe("세션 시작 응답 해석", () => {
  it("새 단어: 카드와 문제", () => {
    const parsed = parseStartSession({
      ...base,
      status: "ok",
      kind: "new",
      filled_from_daily: true,
      purpose: "travel",
      words: [rawWord(word(1)), rawWord(word(2))],
      questions: [rawQuestion(question(2)), rawQuestion(question(1))],
    });
    expect(parsed?.status).toBe("ok");
    if (parsed?.status !== "ok") return;
    expect(parsed.session.kind).toBe("new");
    expect(parsed.session.filledFromDaily).toBe(true);
    expect(parsed.session.words[0]?.exampleTranslation).toBe("예문 1");
    expect(parsed.session.questions.map((q) => q.wordId)).toEqual(["w2", "w1"]);
  });

  it("복습: 카드 없이 문제만", () => {
    const parsed = parseStartSession({
      ...base,
      status: "ok",
      kind: "review",
      resumed: true,
      words: [],
      questions: [rawQuestion(question(1))],
    });
    expect(parsed?.status === "ok" && parsed.session.kind).toBe("review");
    expect(parsed?.status === "ok" && parsed.session.resumed).toBe(true);
  });

  it("소진·콘텐츠 없음·복습 없음·설정 없음", () => {
    expect(parseStartSession({ status: "exhausted", lang: "en", level: 2, purpose: "daily" })?.status).toBe(
      "exhausted",
    );
    expect(parseStartSession({ status: "no_content", lang: "en", level: 4, purpose: "exam" })).toEqual({
      status: "no_content",
      lang: "en",
      level: 4,
      purpose: "exam",
    });
    expect(parseStartSession({ status: "empty" })).toEqual({ status: "empty" });
    expect(parseStartSession({ status: "no_settings" })).toEqual({ status: "no_settings" });
  });

  it("모르는 형식이면 null", () => {
    expect(parseStartSession(null)).toBeNull();
    expect(parseStartSession({ status: "weird" })).toBeNull();
    // 종류 없음 / 옛 응답(distractors, questions 없음)
    expect(parseStartSession({ ...base, status: "ok", words: [rawWord(word(1))], questions: [] })).toBeNull();
    expect(
      parseStartSession({ ...base, status: "ok", kind: "new", words: [rawWord(word(1))], distractors: [] }),
    ).toBeNull();
    // 문제 없음, 보기 중복, 빈 보기
    expect(parseStartSession({ ...base, status: "ok", kind: "review", words: [], questions: [] })).toBeNull();
    for (const choices of [["a", "a"], [], ["a", ""]]) {
      expect(
        parseStartSession({
          ...base,
          status: "ok",
          kind: "review",
          words: [],
          questions: [{ word_id: "w1", word: "x", choices }],
        }),
      ).toBeNull();
    }
    // 새 단어: 카드와 문제의 단어가 다르면
    expect(
      parseStartSession({
        ...base,
        status: "ok",
        kind: "new",
        words: [rawWord(word(1))],
        questions: [rawQuestion(question(2))],
      }),
    ).toBeNull();
  });

  it("시작 응답의 정답 표시는 읽지 않는다", () => {
    const parsed = parseStartSession({
      ...base,
      status: "ok",
      kind: "review",
      words: [],
      questions: [{ ...rawQuestion(question(1)), answer: 0 }],
    });
    expect(parsed?.status === "ok" && parsed.session.questions[0]).toEqual(question(1));
  });
});

describe("새 단어 세트의 바로 보여 주는 정오 표시", () => {
  it("카드의 뜻과 같은 보기 번호", () => {
    expect(knownAnswerIndex(question(1, ["다른1", "뜻1", "다른2"]), [word(1)])).toBe(1);
  });
  it("카드가 없거나(복습) 뜻이 보기에 없으면 null", () => {
    expect(knownAnswerIndex(question(1), [])).toBeNull();
    expect(knownAnswerIndex(question(1, ["a", "b"]), [word(1)])).toBeNull();
  });
});

describe("제출 데이터", () => {
  const questions = [question(1), question(2), question(3, ["뜻3", "x"])];
  const records = [
    { wordId: "w2", choice: 3 },
    { wordId: "w1", choice: 0 },
    { wordId: "w3", choice: 1 },
  ];

  it("문제마다 정확히 한 번, 있는 보기 번호일 때만", () => {
    expect(buildAnswerPayload(questions, records)).toEqual([
      { word_id: "w2", choice: 3 },
      { word_id: "w1", choice: 0 },
      { word_id: "w3", choice: 1 },
    ]);
    expect(buildAnswerPayload(questions, records.slice(0, 2))).toBeNull();
    expect(buildAnswerPayload(questions, [...records.slice(0, 2), { wordId: "w1", choice: 1 }])).toBeNull();
    expect(buildAnswerPayload(questions, [...records.slice(0, 2), { wordId: "zz", choice: 0 }])).toBeNull();
    expect(buildAnswerPayload(questions, [...records.slice(0, 2), { wordId: "w3", choice: 2 }])).toBeNull();
    expect(buildAnswerPayload(questions, [...records.slice(0, 2), { wordId: "w3", choice: -1 }])).toBeNull();
    expect(buildAnswerPayload(questions, [...records.slice(0, 2), { wordId: "w3", choice: 0.5 }])).toBeNull();
  });
});

describe("제출 응답 해석", () => {
  const result = {
    word_id: "w1",
    word: "word1",
    meaning: "뜻1",
    choice: 2,
    answer: 0,
    is_correct: false,
    box: 0,
    due_at: "2026-12-02T05:00:00+00:00",
  };

  it("ok·already_submitted 는 서버 판정 결과를 담는다", () => {
    for (const status of ["ok", "already_submitted"] as const) {
      const parsed = parseSubmitResult({ status, kind: "review", total: 1, correct: 0, results: [result] });
      expect(parsed?.status).toBe(status);
      if (parsed?.status !== status) return;
      if (parsed.status !== "ok" && parsed.status !== "already_submitted") return;
      expect(parsed.results[0]).toEqual({
        wordId: "w1",
        word: "word1",
        meaning: "뜻1",
        choice: 2,
        answer: 0,
        correct: false,
        box: 0,
        dueAt: new Date("2026-12-02T05:00:00Z"),
      });
    }
  });

  it("M2 이전 기록(choice 없음)도 읽는다", () => {
    const parsed = parseSubmitResult({
      status: "already_submitted",
      kind: "new",
      total: 1,
      correct: 1,
      results: [{ ...result, choice: null, is_correct: true, box: 1 }],
    });
    expect(parsed?.status === "already_submitted" && parsed.results[0]?.choice).toBeNull();
  });

  it("M3 XP 필드: 있으면 읽고, 없으면(M3 적용 전 서버) null 로 결과는 그대로", () => {
    const base = { status: "ok", kind: "new", total: 1, correct: 0, results: [result] };
    const withXp = parseSubmitResult({ ...base, xp_correct: 0, xp_bonus: 20, xp_total: 20 });
    expect(withXp?.status === "ok" && withXp.xp).toEqual({ correct: 0, bonus: 20, total: 20 });
    const without = parseSubmitResult(base);
    expect(without?.status === "ok" && without.xp).toBeNull();
    expect(without?.status === "ok" && without.results).toHaveLength(1);
  });

  it("오류 상태", () => {
    for (const status of ["not_found", "invalid_answers", "expired", "not_authenticated"]) {
      expect(parseSubmitResult({ status })).toEqual({ status });
    }
  });

  it("모르는 형식이면 null (옛 응답 포함)", () => {
    expect(parseSubmitResult({ status: "ok", correct: 2, total: 3 })).toBeNull();
    expect(parseSubmitResult({ status: "ok", kind: "new", total: 1, correct: 0, results: [{ ...result, box: 6 }] })).toBeNull();
    expect(
      parseSubmitResult({ status: "ok", kind: "new", total: 1, correct: 0, results: [{ ...result, due_at: "x" }] }),
    ).toBeNull();
    expect(parseSubmitResult(null)).toBeNull();
  });
});

describe("퀴즈 유형 (M2-B)", () => {
  const review = (questions: unknown[]) =>
    parseStartSession({ ...base, status: "ok", kind: "review", words: [], questions });
  const words = ["apple", "banana", "cherry", "grape"];

  it("유형별 문제를 읽는다 (정답 번호·단어는 읽지 않는다)", () => {
    const parsed = review([
      { word_id: "w1", type: "meaning_choice", word: "apple", choices: ["사과", "a", "b", "c"] },
      { word_id: "w2", type: "word_choice", meaning: "사과", choices: words, answer: 0, word: "apple" },
      {
        word_id: "w3",
        type: "sentence_blank",
        sentence: "I eat an ____.",
        sentence_ko: "나는 사과를 먹어요.",
        choices: words,
      },
    ]);
    expect(parsed?.status === "ok" && parsed.session.questions).toEqual([
      { wordId: "w1", type: "meaning_choice", word: "apple", choices: ["사과", "a", "b", "c"] },
      { wordId: "w2", type: "word_choice", meaning: "사과", choices: words },
      {
        wordId: "w3",
        type: "sentence_blank",
        sentence: "I eat an ____.",
        sentenceTranslation: "나는 사과를 먹어요.",
        choices: words,
      },
    ]);
  });

  it("type 이 없으면(이전 서버·이전 세션) 뜻 고르기", () => {
    const parsed = review([{ word_id: "w1", word: "apple", choices: ["사과", "배"] }]);
    expect(parsed?.status === "ok" && parsed.session.questions[0]?.type).toBe("meaning_choice");
  });

  it("모르는 유형·유형별 필수 필드가 없으면 null", () => {
    expect(review([{ word_id: "w1", type: "spelling", word: "apple", choices: words }])).toBeNull();
    expect(review([{ word_id: "w1", type: "word_choice", word: "apple", choices: words }])).toBeNull();
    expect(review([{ word_id: "w1", type: "meaning_choice", meaning: "사과", choices: words }])).toBeNull();
    expect(
      review([{ word_id: "w1", type: "sentence_blank", sentence: "I eat an apple.", sentence_ko: "x", choices: words }]),
    ).toBeNull();
    expect(review([{ word_id: "w1", type: "sentence_blank", sentence: "I eat an ____.", choices: words }])).toBeNull();
  });

  it("새 단어 세트의 즉시 정오: 단어 고르기·빈칸은 카드의 단어와 같은 보기", () => {
    const w = { ...word(1), word: "apple" };
    expect(knownAnswerIndex({ wordId: "w1", type: "word_choice", meaning: "뜻1", choices: ["pear", "apple"] }, [w])).toBe(1);
    expect(
      knownAnswerIndex(
        { wordId: "w1", type: "sentence_blank", sentence: "an ____", sentenceTranslation: "x", choices: ["apple", "pear"] },
        [w],
      ),
    ).toBe(0);
    expect(knownAnswerIndex({ wordId: "w1", type: "word_choice", meaning: "뜻1", choices: ["pear", "plum"] }, [w])).toBeNull();
  });

  it("빈칸 예문 나누기", () => {
    expect(splitBlank("I eat an ____.")).toEqual(["I eat an ", null, "."]);
    expect(splitBlank("____ pie is good.")).toEqual([null, " pie is good."]);
    expect(splitBlank("Get ____ and ____!")).toEqual(["Get ", null, " and ", null, "!"]);
  });
});
