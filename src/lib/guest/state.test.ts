import { describe, expect, it } from "vitest";
import {
  EMPTY_GUEST_STATE,
  applyGuestPatch,
  canEnterStep,
  clearPendingSettings,
  firstMissingStep,
  parseGuestState,
  pendingSettings,
  serializeGuestState,
} from "./state";

const now = new Date("2026-12-01T00:00:00.000Z");

describe("게스트 상태 저장 형식", () => {
  it("저장 → 읽기 왕복", () => {
    const state = applyGuestPatch(EMPTY_GUEST_STATE, { lang: "en", purpose: "travel", level: 3 }, now);
    const restored = parseGuestState(serializeGuestState(state));
    expect(restored).toEqual(state);
    expect(restored.updatedAt).toBe("2026-12-01T00:00:00.000Z");
    expect(restored.version).toBe(1);
  });

  it("깨진 값·다른 버전은 빈 상태", () => {
    expect(parseGuestState(null)).toEqual(EMPTY_GUEST_STATE);
    expect(parseGuestState("{oops")).toEqual(EMPTY_GUEST_STATE);
    expect(parseGuestState(JSON.stringify("text"))).toEqual(EMPTY_GUEST_STATE);
    expect(parseGuestState(JSON.stringify({ version: 2, lang: "en" }))).toEqual(EMPTY_GUEST_STATE);
  });

  it("잘못된 칸은 null 로 본다 (준비 중 언어 포함)", () => {
    const state = parseGuestState(
      JSON.stringify({ version: 1, lang: "ja", purpose: "party", level: 9, tasteDone: "yes" }),
    );
    expect(state).toMatchObject({ lang: null, purpose: null, level: null, tasteDone: false });
  });
});

describe("단계 진행", () => {
  it("아직 고르지 않은 첫 단계", () => {
    expect(firstMissingStep(EMPTY_GUEST_STATE)).toBe("lang");
    const lang = applyGuestPatch(EMPTY_GUEST_STATE, { lang: "en" }, now);
    expect(firstMissingStep(lang)).toBe("purpose");
    const purpose = applyGuestPatch(lang, { purpose: "daily" }, now);
    expect(firstMissingStep(purpose)).toBe("level");
    const level = applyGuestPatch(purpose, { level: 0 }, now);
    expect(firstMissingStep(level)).toBe("taste");
  });

  it("앞 단계를 건너뛰고 들어갈 수 없다", () => {
    const lang = applyGuestPatch(EMPTY_GUEST_STATE, { lang: "en" }, now);
    expect(canEnterStep(lang, "lang")).toBe(true);
    expect(canEnterStep(lang, "purpose")).toBe(true);
    expect(canEnterStep(lang, "level")).toBe(false);
    expect(canEnterStep(lang, "taste")).toBe(false);
  });
});

describe("로그인 후 이관 대기 값", () => {
  it("세 값이 모두 있을 때만 이관 대상", () => {
    const partial = applyGuestPatch(EMPTY_GUEST_STATE, { lang: "en", purpose: "exam" }, now);
    expect(pendingSettings(partial)).toBeNull();
    const full = applyGuestPatch(partial, { level: 0 }, now);
    expect(pendingSettings(full)).toEqual({ lang: "en", purpose: "exam", level: 0 });
  });

  it("정리하면 선택값만 지우고 맛보기 완료 표시는 남긴다", () => {
    const full = applyGuestPatch(
      EMPTY_GUEST_STATE,
      { lang: "en", purpose: "exam", level: 2, tasteDone: true },
      now,
    );
    const cleared = clearPendingSettings(full, now);
    expect(pendingSettings(cleared)).toBeNull();
    expect(cleared.tasteDone).toBe(true);
  });
});
