import { describe, expect, it } from "vitest";
import { dayNumberOf, isoDateOf, koreanDateLabel, kstDayNumber, startOfKstDay, weekdayOf } from "./day";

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

describe("날 수 변환", () => {
  it("한국 날짜의 날 수 = 같은 날짜 문자열의 날 수", () => {
    expect(kstDayNumber(new Date("2026-12-02T14:59:59Z"))).toBe(dayNumberOf("2026-12-02"));
    expect(kstDayNumber(new Date("2026-12-02T15:00:00Z"))).toBe(dayNumberOf("2026-12-03"));
  });

  it("문자열 ↔ 날 수, 잘못된 날짜는 null", () => {
    const n = dayNumberOf("2026-12-02");
    expect(n).not.toBeNull();
    expect(isoDateOf(n as number)).toBe("2026-12-02");
    expect(dayNumberOf("2026-02-30")).toBeNull();
    expect(dayNumberOf("2026-12-2")).toBeNull();
  });

  it("요일과 한국어 표시", () => {
    const n = dayNumberOf("2026-12-02") as number;
    expect(weekdayOf(n)).toBe(3);
    expect(koreanDateLabel(n)).toBe("12월 2일 (수)");
  });
});
