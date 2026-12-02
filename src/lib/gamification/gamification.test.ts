import { describe, expect, it } from "vitest";
import {
  addFriendMessage,
  normalizeFriendCode,
  parseAddFriend,
  parseEarnedXp,
  parseEffort,
  parseFriendCode,
  parseRanking,
  streakMessage,
  weekRangeLabel,
} from "./gamification";

describe("세트 XP 해석", () => {
  it("필드가 있으면 값, 없거나 합계가 안 맞으면 null (M3 적용 전 서버)", () => {
    expect(parseEarnedXp({ xp_correct: 70, xp_bonus: 20, xp_total: 90 })).toEqual({ correct: 70, bonus: 20, total: 90 });
    expect(parseEarnedXp({ status: "ok" })).toBeNull();
    expect(parseEarnedXp({ xp_correct: 70, xp_bonus: 20, xp_total: 80 })).toBeNull();
    expect(parseEarnedXp({ xp_correct: -1, xp_bonus: 20, xp_total: 19 })).toBeNull();
  });
});

describe("연속 출석", () => {
  it("해석: 없으면 null", () => {
    expect(parseEffort({ today_xp: 90, week_xp: 200, streak: 3, attended_today: true })).toEqual({
      todayXp: 90,
      weekXp: 200,
      streak: 3,
      attendedToday: true,
    });
    expect(parseEffort({})).toBeNull();
    expect(parseEffort({ today_xp: 0, week_xp: 0, streak: 0, attended_today: "no" })).toBeNull();
  });

  it("문구: 오늘 함 / 어제까지 이어짐 / 처음", () => {
    expect(streakMessage({ streak: 3, attendedToday: true })).toContain("3일째");
    expect(streakMessage({ streak: 3, attendedToday: false })).toContain("4일째로 이어져요");
    expect(streakMessage({ streak: 0, attendedToday: false })).toContain("시작돼요");
  });
});

describe("랭킹 해석", () => {
  const raw = {
    status: "ok",
    week_start: "2026-11-30",
    friend_count: 1,
    entries: [
      { rank: 1, nickname: "쏭", xp: 120, streak: 2, is_me: false },
      { rank: 2, nickname: "나", xp: 90, streak: 0, is_me: true },
    ],
  };

  it("ok·상태 코드", () => {
    const r = parseRanking(raw);
    expect(r?.status).toBe("ok");
    if (r?.status !== "ok") return;
    expect(r.ranking.entries[1]).toEqual({ rank: 2, nickname: "나", xp: 90, streak: 0, isMe: true });
    expect(parseRanking({ status: "not_registered" })).toEqual({ status: "not_registered" });
  });

  it("모르는 형식이면 null (본인 행이 정확히 하나여야 함)", () => {
    expect(parseRanking(null)).toBeNull();
    expect(parseRanking({ ...raw, week_start: "x" })).toBeNull();
    expect(parseRanking({ ...raw, entries: [{ ...raw.entries[0], xp: -1 }, raw.entries[1]] })).toBeNull();
    expect(parseRanking({ ...raw, entries: [raw.entries[0]] })).toBeNull();
  });

  it("주 범위 문구", () => {
    expect(weekRangeLabel("2026-11-30")).toBe("11월 30일 (월) ~ 12월 6일 (일)");
  });
});

describe("친구 코드", () => {
  it("입력 정리: 공백·하이픈 제거, 대문자", () => {
    expect(normalizeFriendCode(" abcd-efgh ")).toBe("ABCDEFGH");
    expect(normalizeFriendCode("AB CD EF GH")).toBe("ABCDEFGH");
  });

  it("코드 응답: 형식이 다르면 null", () => {
    expect(parseFriendCode({ status: "ok", code: "ABCDEFGH" })).toEqual({ status: "ok", code: "ABCDEFGH" });
    expect(parseFriendCode({ status: "ok", code: "ABCDEFG0" })).toBeNull();
    expect(parseFriendCode({ status: "not_registered" })).toEqual({ status: "not_registered" });
  });

  it("친구 추가 응답·문구", () => {
    expect(parseAddFriend({ status: "ok", nickname: "쏭" })).toEqual({ status: "ok", nickname: "쏭" });
    expect(parseAddFriend({ status: "ok" })).toBeNull();
    for (const status of ["invalid_code", "self", "already_friends", "too_many_attempts", "not_registered", "not_authenticated"]) {
      const r = parseAddFriend({ status });
      expect(r).toEqual({ status });
      if (r) expect(addFriendMessage(r).length).toBeGreaterThan(0);
    }
    expect(parseAddFriend({ status: "weird" })).toBeNull();
    expect(addFriendMessage({ status: "ok", nickname: "쏭" })).toBe("쏭님과 친구가 됐어요!");
  });
});
