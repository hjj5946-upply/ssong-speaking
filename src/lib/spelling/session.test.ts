import { describe, expect, it } from "vitest";
import {
  SPELLING_MAX_INPUT,
  checkSpellingInput,
  firstUnansweredSpelling,
  missedSpelling,
  parseAnswerSpelling,
  parseFinishSpelling,
  parseStartSpelling,
  spellingCapNotice,
  spellingLengthLabel,
  spellingSlots,
} from "./session";

const item = { ord: 1, meaning: "사과", length: 5, answered: false };
const startOk = {
  status: "ok",
  session_id: "s1",
  resumed: false,
  lang: "en",
  level: 0,
  purpose: "daily",
  track: "daily",
  filled_from_daily: false,
  daily_cap: 300,
  today_spell_xp: 40,
  items: [item, { ord: 2, meaning: "고양이", length: 3, answered: false }],
};

describe("시작 응답 해석", () => {
  it("뜻·글자 수, 답하지 않은 문항은 answer = null", () => {
    const r = parseStartSpelling(startOk);
    if (r?.status !== "ok") throw new Error("parse");
    expect(r.session).toMatchObject({ sessionId: "s1", dailyCap: 300, todayXp: 40, level: 0, purpose: "daily" });
    expect(r.session.items[0]).toEqual({ ord: 1, meaning: "사과", length: 5, answer: null });
    expect(firstUnansweredSpelling(r.session.items)).toBe(0);
  });

  it("이어하기: 답한 문항은 정오와 정답 단어를 담는다", () => {
    const r = parseStartSpelling({
      ...startOk,
      resumed: true,
      items: [{ ...item, answered: true, correct: false, word: "apple" }, startOk.items[1]],
    });
    if (r?.status !== "ok") throw new Error("parse");
    expect(r.session.items[0]!.answer).toEqual({ correct: false, word: "apple" });
    expect(firstUnansweredSpelling(r.session.items)).toBe(1);
  });

  it("상태만 있는 응답", () => {
    expect(parseStartSpelling({ status: "no_settings" })).toEqual({ status: "no_settings" });
    expect(parseStartSpelling({ status: "no_content", lang: "ja", level: 0, purpose: "daily" })).toEqual({
      status: "no_content",
      lang: "ja",
      level: 0,
      purpose: "daily",
    });
  });

  it("모양이 틀리면 null: 답하기 전 문항에 정답이 있음, 글자 수 0·불일치, 빈 문항, 모르는 상태", () => {
    expect(parseStartSpelling({ ...startOk, items: [{ ...item, word: "apple" }] })).toBeNull();
    expect(parseStartSpelling({ ...startOk, items: [{ ...item, length: 0 }] })).toBeNull();
    expect(parseStartSpelling({ ...startOk, items: [{ ...item, answered: true, correct: true, word: "apples" }] })).toBeNull();
    expect(parseStartSpelling({ ...startOk, items: [{ ...item, answered: true, word: "apple" }] })).toBeNull();
    expect(parseStartSpelling({ ...startOk, items: [] })).toBeNull();
    expect(parseStartSpelling({ ...startOk, today_spell_xp: undefined })).toBeNull();
    expect(parseStartSpelling({ status: "empty" })).toBeNull();
    expect(parseStartSpelling(null)).toBeNull();
  });
});

describe("답변 응답 해석", () => {
  const ok = { status: "ok", session_id: "s1", ord: 1, correct: true, word: "apple", meaning: "사과" };
  it("정답·오답·이미 답함", () => {
    expect(parseAnswerSpelling(ok)).toEqual({ status: "ok", ord: 1, correct: true, word: "apple", meaning: "사과" });
    expect(parseAnswerSpelling({ ...ok, status: "already_answered", correct: false })).toMatchObject({
      status: "already_answered",
      correct: false,
    });
  });
  it("상태만 있는 응답, 모양이 틀리면 null", () => {
    expect(parseAnswerSpelling({ status: "invalid_input" })).toEqual({ status: "invalid_input" });
    expect(parseAnswerSpelling({ status: "expired" })).toEqual({ status: "expired" });
    expect(parseAnswerSpelling({ ...ok, word: "" })).toBeNull();
    expect(parseAnswerSpelling({ ...ok, correct: "yes" })).toBeNull();
    expect(parseAnswerSpelling({ status: "invalid_choice" })).toBeNull();
  });
});

describe("마감 결과 해석", () => {
  const done = {
    status: "ok",
    session_id: "s1",
    total: 2,
    correct: 1,
    answered: 2,
    completed: true,
    results: [
      { ord: 1, word: "apple", meaning: "사과", answered: true, correct: true },
      { ord: 2, word: "cat", meaning: "고양이", answered: true, correct: false },
    ],
    xp_word: 10,
    xp_bonus: 20,
    xp_total: 30,
    xp_full: 30,
    capped: false,
    daily_cap: 300,
    today_spell_xp: 70,
  };
  it("XP·결과 목록, 틀린 단어만 복기 목록", () => {
    const r = parseFinishSpelling(done);
    if (r?.status !== "ok") throw new Error("parse");
    expect(r.xp).toEqual({ word: 10, bonus: 20, total: 30, full: 30, capped: false });
    expect(r.todayXp).toBe(70);
    expect(missedSpelling(r.results).map((x) => x.word)).toEqual(["cat"]);
    expect(spellingCapNotice(r.xp, r.dailyCap)).toBeNull();
  });
  it("합계 불일치·결과 모양 오류는 null", () => {
    expect(parseFinishSpelling({ ...done, xp_total: 31 })).toBeNull();
    expect(parseFinishSpelling({ ...done, results: [{ ord: 1, word: "apple" }] })).toBeNull();
  });
  it("상한 안내: 받지 못한 XP", () => {
    expect(spellingCapNotice({ word: 0, bonus: 1, total: 1, full: 120, capped: true }, 300)).toContain("119 XP");
  });
});

describe("입력 처리", () => {
  it("앞뒤 공백을 떼고, 비어 있으면 보낼 수 없다", () => {
    expect(checkSpellingInput("")).toEqual({ trimmed: "", canSubmit: false, hint: null });
    expect(checkSpellingInput("   ")).toEqual({ trimmed: "", canSubmit: false, hint: null });
    expect(checkSpellingInput("  Apple ")).toEqual({ trimmed: "Apple", canSubmit: true, hint: null });
  });
  it("한글이 섞이면 영어 키보드 안내(보낼 수는 있다), 너무 길면 보낼 수 없다", () => {
    expect(checkSpellingInput("사과")).toMatchObject({ canSubmit: true, hint: "hangul" });
    expect(checkSpellingInput("ㅁ")).toMatchObject({ hint: "hangul" });
    expect(checkSpellingInput("a".repeat(SPELLING_MAX_INPUT))).toMatchObject({ canSubmit: true, hint: null });
    expect(checkSpellingInput("a".repeat(SPELLING_MAX_INPUT + 1))).toMatchObject({ canSubmit: false, hint: "too_long" });
  });
  it("밑줄 칸: 정답 글자 수만큼, 입력을 앞에서부터 채우고 넘치는 글자는 버린다", () => {
    expect(spellingSlots("", 3)).toEqual(["", "", ""]);
    expect(spellingSlots(" ap", 5)).toEqual(["a", "p", "", "", ""]);
    expect(spellingSlots("apples", 5)).toEqual(["a", "p", "p", "l", "e"]);
    expect(spellingLengthLabel(" ap ", 5)).toBe("2 / 5글자");
  });
});
