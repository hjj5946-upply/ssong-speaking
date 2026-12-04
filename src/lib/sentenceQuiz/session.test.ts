import { describe, expect, it } from "vitest";
import {
  choiceMark,
  firstUnansweredItem,
  missedResults,
  parseAnswerSentenceQuiz,
  parseFinishSentenceQuiz,
  parseStartSentenceQuiz,
  sentenceQuizCapNotice,
  type SentenceQuizItem,
} from "./session";

const meaningItem = {
  ord: 1,
  type: "meaning",
  sentence: "I am happy.",
  choices: ["나는 행복해요.", "나는 배고파요.", "고양이가 있어요.", "물 주세요."],
  answered: false,
};
const blankItem = {
  ord: 2,
  type: "blank",
  blank_sentence: "I drink ____.",
  translation: "나는 우유를 마셔요.",
  choices: ["bread", "milk", "school", "happy"],
  answered: false,
};
const startOk = {
  status: "ok",
  session_id: "s1",
  kind: "quiz",
  resumed: false,
  lang: "en",
  level: 0,
  purpose: "daily",
  track: "daily",
  filled_from_daily: false,
  daily_cap: 300,
  today_squiz_xp: 40,
  items: [meaningItem, blankItem],
};

describe("시작 응답 해석", () => {
  it("유형별 문제 내용, 답하지 않은 문항은 answer = null", () => {
    const r = parseStartSentenceQuiz(startOk);
    expect(r?.status).toBe("ok");
    if (r?.status !== "ok") return;
    expect(r.session).toMatchObject({ sessionId: "s1", kind: "quiz", dailyCap: 300, todayXp: 40 });
    expect(r.session.items[0]).toEqual({
      ord: 1,
      prompt: { type: "meaning", sentence: "I am happy." },
      choices: meaningItem.choices,
      answer: null,
    });
    expect(r.session.items[1]!.prompt).toEqual({
      type: "blank",
      blankSentence: "I drink ____.",
      translation: "나는 우유를 마셔요.",
    });
  });

  it("이어하기: 답한 문항은 고른 번호·정답 번호·원문·번역을 담는다", () => {
    const r = parseStartSentenceQuiz({
      ...startOk,
      resumed: true,
      items: [
        { ...meaningItem, answered: true, choice: 1, answer: 0, correct: false, translation: "나는 행복해요." },
        blankItem,
      ],
    });
    if (r?.status !== "ok") throw new Error("parse");
    expect(r.session.items[0]!.answer).toEqual({
      choice: 1,
      answer: 0,
      correct: false,
      sentence: "I am happy.",
      translation: "나는 행복해요.",
    });
    expect(firstUnansweredItem(r.session.items)).toBe(1);
  });

  it("상태만 있는 응답 (empty 는 복습할 문장 없음)", () => {
    expect(parseStartSentenceQuiz({ status: "empty" })).toEqual({ status: "empty" });
    expect(parseStartSentenceQuiz({ status: "no_settings" })).toEqual({ status: "no_settings" });
    expect(parseStartSentenceQuiz({ status: "no_content", lang: "ja", level: 0, purpose: "daily" })).toEqual({
      status: "no_content",
      lang: "ja",
      level: 0,
      purpose: "daily",
    });
  });

  it("모양이 틀리면 null: 보기 중복, 빈칸 없는 빈칸 문장, 정오와 번호 불일치, 모르는 유형·종류", () => {
    expect(parseStartSentenceQuiz({ ...startOk, items: [{ ...meaningItem, choices: ["a", "a", "b", "c"] }] })).toBeNull();
    expect(parseStartSentenceQuiz({ ...startOk, items: [{ ...blankItem, blank_sentence: "I drink milk." }] })).toBeNull();
    expect(
      parseStartSentenceQuiz({
        ...startOk,
        items: [{ ...meaningItem, answered: true, choice: 0, answer: 0, correct: false, translation: "x" }],
      }),
    ).toBeNull();
    expect(parseStartSentenceQuiz({ ...startOk, items: [{ ...meaningItem, type: "order" }] })).toBeNull();
    expect(parseStartSentenceQuiz({ ...startOk, kind: "word" })).toBeNull();
    expect(parseStartSentenceQuiz({ ...startOk, items: [] })).toBeNull();
    expect(parseStartSentenceQuiz(null)).toBeNull();
  });
});

describe("답변 응답 해석", () => {
  const ok = {
    status: "ok",
    session_id: "s1",
    ord: 2,
    type: "blank",
    choice: 1,
    answer: 1,
    correct: true,
    sentence: "I drink milk.",
    translation: "나는 우유를 마셔요.",
  };
  it("정답·오답", () => {
    expect(parseAnswerSentenceQuiz(ok, 4)).toEqual({
      status: "ok",
      ord: 2,
      choice: 1,
      answer: 1,
      correct: true,
      sentence: "I drink milk.",
      translation: "나는 우유를 마셔요.",
    });
    expect(parseAnswerSentenceQuiz({ ...ok, status: "already_answered", choice: 3, correct: false }, 4)?.status).toBe(
      "already_answered",
    );
  });
  it("범위 밖 번호·정오 불일치는 null, 상태만 있는 응답", () => {
    expect(parseAnswerSentenceQuiz({ ...ok, answer: 4 }, 4)).toBeNull();
    expect(parseAnswerSentenceQuiz({ ...ok, correct: false }, 4)).toBeNull();
    expect(parseAnswerSentenceQuiz({ status: "expired" }, 4)).toEqual({ status: "expired" });
    expect(parseAnswerSentenceQuiz({ status: "invalid_choice" }, 4)).toEqual({ status: "invalid_choice" });
  });
});

describe("마감 결과 해석", () => {
  const done = {
    status: "ok",
    session_id: "s1",
    kind: "review",
    total: 2,
    correct: 1,
    answered: 2,
    completed: true,
    results: [
      { ord: 1, type: "meaning", sentence: "I am happy.", translation: "나는 행복해요.", answered: true, correct: true },
      { ord: 2, type: "blank", sentence: "I drink milk.", translation: "나는 우유를 마셔요.", answered: true, correct: false },
    ],
    xp_sentence: 10,
    xp_bonus: 20,
    xp_total: 30,
    xp_full: 30,
    capped: false,
    daily_cap: 300,
    today_squiz_xp: 70,
  };
  it("XP·결과 목록, 틀린 문장만 복기 목록", () => {
    const r = parseFinishSentenceQuiz(done);
    if (r?.status !== "ok") throw new Error("parse");
    expect(r.kind).toBe("review");
    expect(r.xp).toEqual({ sentence: 10, bonus: 20, total: 30, full: 30, capped: false });
    expect(r.todayXp).toBe(70);
    expect(missedResults(r.results).map((x) => x.ord)).toEqual([2]);
    expect(sentenceQuizCapNotice(r.xp, r.dailyCap)).toBeNull();
  });
  it("합계 불일치는 null", () => {
    expect(parseFinishSentenceQuiz({ ...done, xp_total: 31 })).toBeNull();
  });
  it("상한 안내: 받지 못한 XP", () => {
    expect(sentenceQuizCapNotice({ sentence: 0, bonus: 1, total: 1, full: 120, capped: true }, 300)).toContain("119 XP");
  });
});

describe("보기 표시", () => {
  const answer = { choice: 2, answer: 0, correct: false, sentence: "s", translation: "t" };
  it("답하기 전: 고른 보기만 selected", () => {
    expect([0, 1, 2, 3].map((i) => choiceMark(i, 1, null))).toEqual([null, "selected", null, null]);
  });
  it("답한 뒤: 정답 correct, 내가 고른 오답 wrong", () => {
    expect([0, 1, 2, 3].map((i) => choiceMark(i, 2, answer))).toEqual(["correct", null, "wrong", null]);
    const right = { ...answer, choice: 0, correct: true };
    expect([0, 1].map((i) => choiceMark(i, 0, right))).toEqual(["correct", null]);
  });
  it("모두 답했으면 firstUnansweredItem = -1", () => {
    const items: SentenceQuizItem[] = [
      { ord: 1, prompt: { type: "meaning", sentence: "a" }, choices: ["x", "y"], answer },
    ];
    expect(firstUnansweredItem(items)).toBe(-1);
  });
});
