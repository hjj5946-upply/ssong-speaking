import { describe, expect, it } from "vitest";
import {
  addFriendMessage,
  friendLimitNotice,
  normalizeFriendCode,
  parseAddFriend,
  parseEarnedXp,
  parseEffort,
  parseFriendCode,
  parseRanking,
  parseRemoveFriend,
  removeFriendMessage,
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
    expect(r.ranking.entries[1]).toEqual({
      rank: 2,
      nickname: "나",
      xp: 90,
      streak: 0,
      isMe: true,
      avatarKey: "a01", // avatar_key 가 없으면 기본 아바타
      badgeKey: null, // badge_key 가 없으면(M10-B 적용 전 서버) 대표 배지 없음
    });
    expect(parseRanking({ status: "not_registered" })).toEqual({ status: "not_registered" });
  });

  it("avatar_key: 있으면 그 값, 없거나 모르는 값이면 기본 아바타", () => {
    const withAvatar = parseRanking({
      ...raw,
      entries: [
        { ...raw.entries[0], avatar_key: "a07" },
        { ...raw.entries[1], avatar_key: "a99" },
      ],
    });
    expect(withAvatar?.status === "ok" && withAvatar.ranking.entries.map((e) => e.avatarKey)).toEqual(["a07", "a01"]);
  });

  it("friend_limit: 있으면 값, 없으면 null (M5 적용 전 서버), 이상한 값이면 응답 전체가 null", () => {
    const withLimit = parseRanking({ ...raw, friend_limit: 30 });
    expect(withLimit?.status === "ok" && withLimit.ranking.friendLimit).toBe(30);
    const without = parseRanking(raw);
    expect(without?.status === "ok" && without.ranking.friendLimit).toBeNull();
    expect(parseRanking({ ...raw, friend_limit: 0 })).toBeNull();
    expect(parseRanking({ ...raw, friend_limit: "30" })).toBeNull();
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

  it("인원 상한 응답: limit·whose 가 있어야 해석된다, 문구는 누가 가득 찼는지 구분한다", () => {
    expect(parseAddFriend({ status: "friend_limit", limit: 30, whose: "me" })).toEqual({
      status: "friend_limit",
      limit: 30,
      whose: "me",
    });
    expect(parseAddFriend({ status: "friend_limit", limit: 30 })).toBeNull();
    expect(parseAddFriend({ status: "friend_limit", limit: 30, whose: "other" })).toBeNull();
    expect(parseAddFriend({ status: "friend_limit", limit: 0, whose: "me" })).toBeNull();
    expect(addFriendMessage({ status: "friend_limit", limit: 30, whose: "me" })).toContain("30명까지");
    expect(addFriendMessage({ status: "friend_limit", limit: 30, whose: "friend" })).toContain("상대의 친구");
  });
});

describe("친구 삭제", () => {
  it("응답 해석: ok 는 닉네임 필수, 모르는 status 는 null", () => {
    expect(parseRemoveFriend({ status: "ok", nickname: "쏭" })).toEqual({ status: "ok", nickname: "쏭" });
    expect(parseRemoveFriend({ status: "ok" })).toBeNull();
    expect(parseRemoveFriend({ status: "weird" })).toBeNull();
    expect(parseRemoveFriend(null)).toBeNull();
    for (const status of ["not_found", "not_registered", "not_authenticated"]) {
      const r = parseRemoveFriend({ status });
      expect(r).toEqual({ status });
      if (r) expect(removeFriendMessage(r).length).toBeGreaterThan(0);
    }
  });

  it("문구", () => {
    expect(removeFriendMessage({ status: "ok", nickname: "쏭" })).toBe("쏭님을 삭제했어요.");
    expect(removeFriendMessage({ status: "not_found" })).toContain("이미 친구가 아니에요");
  });

  it("상한 안내: 여유가 있거나 상한을 모르면 숨긴다", () => {
    expect(friendLimitNotice({ friendCount: 29, friendLimit: 30 })).toBeNull();
    expect(friendLimitNotice({ friendCount: 30, friendLimit: null })).toBeNull();
    expect(friendLimitNotice({ friendCount: 30, friendLimit: 30 })).toContain("30명까지");
    expect(friendLimitNotice({ friendCount: 31, friendLimit: 30 })).toContain("30명까지");
  });
});
