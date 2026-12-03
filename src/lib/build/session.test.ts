import { describe, expect, it } from "vitest";
import {
  buildCapNotice,
  canCheck,
  firstUnanswered,
  parseAnswerBuild,
  parseFinishBuild,
  parseStartBuild,
  placedPieces,
  placePiece,
  remainingPieces,
  removePiece,
  type BuildItem,
  type BuildPiece,
} from "./session";

const pieces: BuildPiece[] = [
  { id: 1, text: "you." },
  { id: 2, text: "Thank" },
  { id: 3, text: "very" },
  { id: 4, text: "much" },
];

describe("조각 조립", () => {
  it("아래 조각을 누르면 문장 영역 끝으로 이동", () => {
    let placed: number[] = [];
    placed = placePiece(pieces, placed, 2);
    placed = placePiece(pieces, placed, 1);
    expect(placed).toEqual([2, 1]);
    expect(placedPieces(pieces, placed).map((p) => p.text)).toEqual(["Thank", "you."]);
    expect(remainingPieces(pieces, placed).map((p) => p.id)).toEqual([3, 4]);
  });

  it("이미 놓은 조각·없는 조각은 무시", () => {
    expect(placePiece(pieces, [2], 2)).toEqual([2]);
    expect(placePiece(pieces, [2], 99)).toEqual([2]);
  });

  it("문장 영역의 조각을 누르면 되돌아가고, 뒤 조각은 앞으로 당겨진다", () => {
    const placed = removePiece([2, 1, 3], 1);
    expect(placed).toEqual([2, 3]);
    // 되돌아간 조각은 원래 표시 순서 자리로
    expect(remainingPieces(pieces, placed).map((p) => p.id)).toEqual([1, 4]);
    expect(removePiece([2, 3], 4)).toEqual([2, 3]);
  });

  it("[확인]은 모든 조각을 놓았을 때만", () => {
    expect(canCheck(pieces, [])).toBe(false);
    expect(canCheck(pieces, [2, 1, 3])).toBe(false);
    expect(canCheck(pieces, [2, 1, 3, 4])).toBe(true);
    expect(canCheck(pieces, [2, 1, 3, 3])).toBe(false);
    expect(canCheck(pieces, [2, 1, 3, 9])).toBe(false);
    // 놓고 → 빼면 다시 비활성
    expect(canCheck(pieces, removePiece([2, 1, 3, 4], 4))).toBe(false);
  });

  it("이어하기: 처음으로 답하지 않은 문항", () => {
    const item = (answered: boolean): BuildItem => ({
      ord: 1,
      translation: "",
      pieces,
      answer: answered ? { correct: true, sentence: "x", translation: "" } : null,
    });
    expect(firstUnanswered([item(true), item(false), item(false)])).toBe(1);
    expect(firstUnanswered([item(false)])).toBe(0);
    expect(firstUnanswered([item(true), item(true)])).toBe(-1);
  });
});

describe("서버 응답 해석", () => {
  const startRaw = {
    status: "ok",
    session_id: "s1",
    resumed: true,
    lang: "en",
    level: 0,
    purpose: "daily",
    track: "daily",
    filled_from_daily: false,
    daily_cap: 300,
    today_build_xp: 40,
    items: [
      { ord: 1, translation: "정말 감사합니다.", pieces: [{ id: 1, text: "you." }, { id: 2, text: "Thank" }], answered: true, correct: false, sentence: "Thank you." },
      { ord: 2, translation: "물 주세요.", pieces: [{ id: 1, text: "please." }, { id: 2, text: "Water," }], answered: false },
    ],
  };

  it("시작: 답한 문항만 결과를 갖는다", () => {
    const r = parseStartBuild(startRaw);
    expect(r?.status).toBe("ok");
    if (r?.status !== "ok") return;
    expect(r.session.todayBuildXp).toBe(40);
    expect(r.session.items[0]?.answer).toEqual({ correct: false, sentence: "Thank you.", translation: "정말 감사합니다." });
    expect(r.session.items[1]?.answer).toBeNull();
  });

  it("시작: 형식이 다르면 null", () => {
    expect(parseStartBuild({ ...startRaw, items: [] })).toBeNull();
    expect(parseStartBuild({ ...startRaw, items: [{ ...startRaw.items[1], pieces: [{ id: 1, text: "a" }, { id: 1, text: "b" }] }] })).toBeNull();
    expect(parseStartBuild({ ...startRaw, items: [{ ...startRaw.items[1], answered: true }] })).toBeNull();
    expect(parseStartBuild({ ...startRaw, daily_cap: -1 })).toBeNull();
    expect(parseStartBuild({ status: "no_settings" })).toEqual({ status: "no_settings" });
    expect(parseStartBuild({ status: "no_content", lang: "ja", level: 0, purpose: "daily" })).toEqual({
      status: "no_content",
      lang: "ja",
      level: 0,
      purpose: "daily",
    });
    expect(parseStartBuild(null)).toBeNull();
  });

  it("답변", () => {
    expect(
      parseAnswerBuild({ status: "ok", session_id: "s1", ord: 2, correct: true, sentence: "Water, please.", translation: "물 주세요." }),
    ).toEqual({ status: "ok", ord: 2, correct: true, sentence: "Water, please.", translation: "물 주세요." });
    expect(parseAnswerBuild({ status: "already_answered", ord: 2, correct: false, sentence: "x", translation: "" })?.status).toBe(
      "already_answered",
    );
    for (const status of ["not_found", "invalid_order", "finished", "expired", "not_authenticated"]) {
      expect(parseAnswerBuild({ status })).toEqual({ status });
    }
    expect(parseAnswerBuild({ status: "ok", ord: 2, correct: true })).toBeNull();
    expect(parseAnswerBuild({ status: "weird" })).toBeNull();
  });

  it("마감", () => {
    const raw = {
      status: "ok",
      session_id: "s1",
      total: 2,
      correct: 1,
      answered: 2,
      completed: true,
      results: [
        { ord: 1, sentence_id: "a", sentence: "Thank you.", translation: "감사", answered: true, correct: false },
        { ord: 2, sentence_id: "b", sentence: "Water, please.", translation: "물", answered: true, correct: true },
      ],
      xp_sentence: 10,
      xp_bonus: 20,
      xp_total: 30,
      xp_full: 30,
      capped: false,
      daily_cap: 300,
      today_build_xp: 30,
    };
    const r = parseFinishBuild(raw);
    expect(r?.status).toBe("ok");
    if (r?.status !== "ok") return;
    expect(r.xp).toEqual({ sentence: 10, bonus: 20, total: 30, full: 30, capped: false });
    expect(r.results.map((x) => x.correct)).toEqual([false, true]);
    expect(parseFinishBuild({ ...raw, xp_total: 31 })).toBeNull();
    expect(parseFinishBuild({ ...raw, status: "already_finished" })?.status).toBe("already_finished");
    expect(parseFinishBuild({ status: "not_found" })).toEqual({ status: "not_found" });
  });

  it("상한 안내", () => {
    expect(buildCapNotice({ sentence: 10, bonus: 20, total: 30, full: 30, capped: false }, 300)).toBeNull();
    expect(buildCapNotice({ sentence: 0, bonus: 0, total: 0, full: 120, capped: true }, 300)).toContain("120 XP는 받지 못했어요");
  });
});
