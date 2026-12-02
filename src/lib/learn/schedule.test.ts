import { describe, expect, it } from "vitest";
import { summarizeSchedule } from "./schedule";

describe("다음 복습 예정 요약", () => {
  // 지금: 한국 시간 12월 2일 23:30
  const now = new Date("2026-12-02T14:30:00Z");
  const kstMidnight = (date: string) => new Date(`${date}T00:00:00+09:00`);

  it("상자 0은 바로 다시, 나머지는 한국 날짜 기준 며칠 뒤", () => {
    const groups = summarizeSchedule(
      [
        { box: 1, dueAt: kstMidnight("2026-12-03") },
        { box: 0, dueAt: now },
        { box: 2, dueAt: kstMidnight("2026-12-05") },
        { box: 1, dueAt: kstMidnight("2026-12-03") },
        { box: 0, dueAt: now },
        { box: 5, dueAt: kstMidnight("2027-01-01") },
      ],
      now,
    );
    expect(groups.map((g) => [g.label, g.count])).toEqual([
      ["바로 다시", 2],
      ["내일", 2],
      ["3일 뒤", 1],
      ["30일 뒤", 1],
    ]);
  });

  it("자정을 넘긴 직후에도 한국 날짜로 센다", () => {
    const afterMidnight = new Date("2026-12-02T15:00:00Z"); // KST 12-03 00:00
    expect(summarizeSchedule([{ box: 1, dueAt: kstMidnight("2026-12-04") }], afterMidnight)[0]?.label).toBe("내일");
  });

  it("이미 지난 일정은 오늘", () => {
    expect(summarizeSchedule([{ box: 3, dueAt: kstMidnight("2026-11-30") }], now)[0]?.label).toBe("오늘");
  });

  it("빈 목록", () => {
    expect(summarizeSchedule([], now)).toEqual([]);
  });
});
