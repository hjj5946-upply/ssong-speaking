import { describe, expect, it } from "vitest";
import { isSaveSettingsResult, parseSettingsRow } from "./settings";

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
