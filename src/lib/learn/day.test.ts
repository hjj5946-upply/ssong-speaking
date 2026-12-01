import { describe, expect, it } from "vitest";
import { startOfKstDay } from "./day";

describe("한국 날짜 기준 오늘", () => {
  it("KST 23:59:59 는 그날 0시(KST) = 전날 15:00 UTC", () => {
    expect(startOfKstDay(new Date("2026-12-01T14:59:59.999Z")).toISOString()).toBe("2026-11-30T15:00:00.000Z");
  });

  it("KST 자정이 되면 다음 날로 바뀐다", () => {
    expect(startOfKstDay(new Date("2026-12-01T15:00:00.000Z")).toISOString()).toBe("2026-12-01T15:00:00.000Z");
  });

  it("UTC 자정 직후(KST 오전 9시)도 같은 한국 날짜", () => {
    expect(startOfKstDay(new Date("2026-12-02T00:30:00.000Z")).toISOString()).toBe("2026-12-01T15:00:00.000Z");
  });

  it("연말 경계", () => {
    expect(startOfKstDay(new Date("2026-12-31T15:00:00.000Z")).toISOString()).toBe("2026-12-31T15:00:00.000Z");
    expect(startOfKstDay(new Date("2026-12-31T14:00:00.000Z")).toISOString()).toBe("2026-12-30T15:00:00.000Z");
  });
});
