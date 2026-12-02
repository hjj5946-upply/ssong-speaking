import { describe, expect, it } from "vitest";
import { isSaveSettingsResult, parseSettingsRow, settingsHref, settingsReturnPath } from "./settings";

describe("서버 설정 형식", () => {
  it("올바른 행", () => {
    expect(parseSettingsRow({ lang: "en", purpose: "travel", level: 3, updated_at: "x" })).toEqual({
      lang: "en",
      purpose: "travel",
      level: 3,
    });
  });

  it("모르는 값이면 null", () => {
    expect(parseSettingsRow(null)).toBeNull();
    expect(parseSettingsRow({ lang: "fr", purpose: "travel", level: 3 })).toBeNull();
    expect(parseSettingsRow({ lang: "en", purpose: "travel", level: 6 })).toBeNull();
  });

  it("저장 결과 코드", () => {
    expect(isSaveSettingsResult("ok")).toBe(true);
    expect(isSaveSettingsResult("not_registered")).toBe(true);
    expect(isSaveSettingsResult("boom")).toBe(false);
  });
});

describe("설정 저장 후 돌아갈 곳", () => {
  const SETTINGS = "/me/settings/";
  const searchOf = (href: string) => href.slice(href.indexOf("?"));

  it("학습 화면의 [수준·목적 바꾸기]로 들어오면 학습 탭으로", () => {
    const href = settingsHref(SETTINGS, "learn");
    expect(href).toBe("/me/settings/?from=learn");
    expect(settingsReturnPath(searchOf(href), false)).toBe("/learn/");
  });

  it("오늘의 학습 카드(홈)의 [바꾸기]로 들어오면 홈으로", () => {
    const href = settingsHref(SETTINGS, "home");
    expect(href).toBe("/me/settings/?from=home");
    expect(settingsReturnPath(searchOf(href), false)).toBe("/home/");
  });

  it("내 정보·홈의 설정 카드에서 들어오면(쿼리 없음) 내 정보로", () => {
    expect(settingsReturnPath("", false)).toBe("/me/");
  });

  it("첫 설정이면 진입 경로와 관계없이 홈으로", () => {
    expect(settingsReturnPath("?from=learn", true)).toBe("/home/");
  });

  it("허용 목록에 없는 값은 무시하고 내 정보로 (외부 주소로 가지 않음)", () => {
    for (const search of [
      "?from=https://evil.example",
      "?from=//evil.example",
      "?from=/learn/",
      "?from=toString",
      "?from=__proto__",
      "?from=",
    ]) {
      expect(settingsReturnPath(search, false)).toBe("/me/");
    }
  });
});
