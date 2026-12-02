import { describe, expect, it } from "vitest";
import {
  AVATAR_COLORS,
  AVATAR_KEYS,
  AVATAR_LOOKS,
  AVATAR_SHAPES,
  DEFAULT_AVATAR_KEY,
  NICKNAME_COOLDOWN_DAYS,
  NICKNAME_RULE_NOTICE,
  avatarKeyOf,
  avatarLook,
  changeNicknameMessage,
  cooldownNotice,
  cooldownUntil,
  isAvatarKey,
  nextChangeLabel,
  parseChangeNickname,
  parseSetAvatar,
  setAvatarMessage,
} from "./profile";

const DAY = 86400e3;

describe("아바타 목록", () => {
  it("12종 = 색 4 x 모양 3, key 는 a01~a12", () => {
    expect(AVATAR_COLORS).toHaveLength(4);
    expect(AVATAR_SHAPES).toHaveLength(3);
    expect(AVATAR_KEYS).toHaveLength(12);
    expect([...AVATAR_KEYS]).toEqual(["a01", "a02", "a03", "a04", "a05", "a06", "a07", "a08", "a09", "a10", "a11", "a12"]);
    expect(DEFAULT_AVATAR_KEY).toBe("a01");
  });

  it("색 우선 정렬: 같은 색 3개씩, 모양은 돌아간다", () => {
    expect(avatarLook("a01")).toMatchObject({ color: "lemon", shape: "round" });
    expect(avatarLook("a03")).toMatchObject({ color: "lemon", shape: "drop" });
    expect(avatarLook("a04")).toMatchObject({ color: "violet", shape: "round" });
    expect(avatarLook("a12")).toMatchObject({ color: "rose", shape: "drop" });
  });

  it("12종의 색·모양 조합이 모두 다르고 읽을 이름이 있다", () => {
    const pairs = AVATAR_LOOKS.map((l) => `${l.color}/${l.shape}`);
    expect(new Set(pairs).size).toBe(12);
    const labels = AVATAR_LOOKS.map((l) => l.label);
    expect(new Set(labels).size).toBe(12);
    for (const label of labels) expect(label.length).toBeGreaterThan(0);
    expect(avatarLook("a01").label).toBe("노랑 동그라미");
  });

  it("모르는 값은 기본 아바타로 떨어진다", () => {
    expect(isAvatarKey("a01")).toBe(true);
    expect(isAvatarKey("a13")).toBe(false);
    expect(isAvatarKey("A01")).toBe(false);
    expect(avatarKeyOf("a07")).toBe("a07");
    expect(avatarKeyOf("a99")).toBe("a01");
    expect(avatarKeyOf(null)).toBe("a01");
    expect(avatarKeyOf(undefined)).toBe("a01");
    expect(avatarKeyOf(7)).toBe("a01");
  });
});

describe("아바타 저장 응답", () => {
  it("ok 는 허용 목록 안의 key 만, 모르는 status 는 null", () => {
    expect(parseSetAvatar({ status: "ok", avatar_key: "a05" })).toEqual({ status: "ok", avatarKey: "a05" });
    expect(parseSetAvatar({ status: "ok", avatar_key: "a99" })).toBeNull();
    expect(parseSetAvatar({ status: "ok" })).toBeNull();
    expect(parseSetAvatar({ status: "weird" })).toBeNull();
    expect(parseSetAvatar(null)).toBeNull();
    for (const status of ["invalid_avatar", "not_authenticated", "not_registered"]) {
      const r = parseSetAvatar({ status });
      expect(r).toEqual({ status });
      if (r) expect(setAvatarMessage(r).length).toBeGreaterThan(0);
    }
  });

  it("문구", () => {
    expect(setAvatarMessage({ status: "ok", avatarKey: "a05" })).toBe("아바타를 바꿨어요.");
    expect(setAvatarMessage({ status: "invalid_avatar" })).toContain("고를 수 없는");
  });
});

describe("닉네임 변경 응답", () => {
  it("ok: 닉네임과 다음 변경 가능 시각이 둘 다 있어야 한다", () => {
    const at = "2026-12-09T05:00:00.000Z";
    expect(parseChangeNickname({ status: "ok", nickname: "쏭이", next_change_at: at })).toEqual({
      status: "ok",
      nickname: "쏭이",
      nextChangeAt: at,
    });
    expect(parseChangeNickname({ status: "ok", nickname: "쏭이" })).toBeNull();
    expect(parseChangeNickname({ status: "ok", next_change_at: at })).toBeNull();
    expect(parseChangeNickname({ status: "ok", nickname: "쏭이", next_change_at: "어제" })).toBeNull();
  });

  it("cooldown: 다음 변경 가능 시각이 있어야 한다", () => {
    const at = "2026-12-09T05:00:00.000Z";
    expect(parseChangeNickname({ status: "cooldown", next_change_at: at })).toEqual({
      status: "cooldown",
      nextChangeAt: at,
    });
    expect(parseChangeNickname({ status: "cooldown" })).toBeNull();
  });

  it("실패 코드와 모르는 status", () => {
    for (const status of [
      "invalid_nickname",
      "nickname_taken",
      "same_nickname",
      "not_authenticated",
      "not_registered",
    ]) {
      const r = parseChangeNickname({ status });
      expect(r).toEqual({ status });
      if (r) expect(changeNicknameMessage(r).length).toBeGreaterThan(0);
    }
    expect(parseChangeNickname({ status: "weird" })).toBeNull();
    expect(parseChangeNickname(null)).toBeNull();
  });

  it("문구: 바꾼 뒤·쿨다운·중복·같은 닉네임", () => {
    expect(changeNicknameMessage({ status: "ok", nickname: "쏭이", nextChangeAt: "2026-12-09T05:00:00Z" })).toContain(
      "쏭이",
    );
    expect(changeNicknameMessage({ status: "cooldown", nextChangeAt: "2026-12-09T05:00:00Z" })).toContain("12월 9일");
    expect(changeNicknameMessage({ status: "nickname_taken" })).toContain("이미 쓰고 있는");
    expect(changeNicknameMessage({ status: "same_nickname" })).toContain("같아요");
    expect(NICKNAME_RULE_NOTICE).toContain("7일에 한 번");
  });
});

describe("쿨다운 계산 (표시용. 최종 판단은 서버)", () => {
  const now = new Date("2026-12-09T00:00:00.000Z");

  it("아직 바꾼 적 없으면 제한 없음", () => {
    expect(cooldownUntil(null, now)).toBeNull();
    expect(cooldownNotice(null, now)).toBeNull();
  });

  it("경계: 7일에서 1초 모자라면 남아 있고, 정확히 7일이면 끝난다", () => {
    const sixDays23h = new Date(now.getTime() - (7 * DAY - 1000)).toISOString();
    expect(cooldownUntil(sixDays23h, now)).not.toBeNull();
    expect(cooldownNotice(sixDays23h, now)).toContain("7일에 한 번");

    const exactly7 = new Date(now.getTime() - 7 * DAY).toISOString();
    expect(cooldownUntil(exactly7, now)).toBeNull();
    expect(cooldownNotice(exactly7, now)).toBeNull();

    const over = new Date(now.getTime() - 8 * DAY).toISOString();
    expect(cooldownUntil(over, now)).toBeNull();
  });

  it("다음 변경 가능 시각은 마지막 변경 + 7일", () => {
    const changed = "2026-12-05T01:00:00.000Z";
    expect(cooldownUntil(changed, now)).toBe("2026-12-12T01:00:00.000Z");
    expect(NICKNAME_COOLDOWN_DAYS).toBe(7);
  });

  it("시각이 깨졌으면 제한 없음·빈 문구", () => {
    expect(cooldownUntil("어제", now)).toBeNull();
    expect(nextChangeLabel("어제")).toBe("");
  });

  it("날짜 문구는 한국 시간 기준 (UTC 2026-12-11 16:00 = KST 12월 12일)", () => {
    expect(nextChangeLabel("2026-12-11T16:00:00.000Z")).toBe("12월 12일 (토)");
    expect(nextChangeLabel("2026-12-11T14:00:00.000Z")).toBe("12월 11일 (금)");
  });
});
