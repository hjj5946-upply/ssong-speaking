import { describe, expect, it } from "vitest";
import { buildGrassWeeks, grassLevel, parseDashboard, progressPercent, reviewDueTotal, reviewStartHref } from "./dashboard";

const raw = {
  status: "ok",
  lang: "en",
  today: "2026-12-02",
  today_words: 12,
  review_due: 3,
  learned_words: 20,
  levels: [0, 1, 2, 3, 4, 5].map((level) => ({ level, learned: level < 2 ? 10 : 0, total: 30 })),
  grass_start: "2026-09-14",
  grass: [
    { date: "2026-12-01", count: 20 },
    { date: "2026-12-02", count: 12 },
  ],
};

describe("대시보드 응답 해석", () => {
  it("ok", () => {
    const parsed = parseDashboard(raw);
    expect(parsed?.status).toBe("ok");
    if (parsed?.status !== "ok") return;
    const d = parsed.dashboard;
    expect([d.todayWords, d.reviewDue, d.learnedWords]).toEqual([12, 3, 20]);
    expect(d.levels[1]).toEqual({ level: 1, learned: 10, total: 30 });
    expect(d.grass.get("2026-12-01")).toBe(20);
  });

  it("M3 XP·연속 출석: 있으면 읽고, 없으면(M3 적용 전 서버) null", () => {
    const withEffort = parseDashboard({ ...raw, today_xp: 90, week_xp: 200, streak: 2, attended_today: true });
    expect(withEffort?.status === "ok" && withEffort.dashboard.effort).toEqual({
      todayXp: 90,
      weekXp: 200,
      streak: 2,
      attendedToday: true,
    });
    const without = parseDashboard(raw);
    expect(without?.status === "ok" && without.dashboard.effort).toBeNull();
  });

  it("복습할 문장 수(M9-A): 있으면 읽고, 없으면(적용 전 서버) 0. 홈 알림은 단어 + 문장", () => {
    const withSentences = parseDashboard({ ...raw, review_due_sentences: 4 });
    if (withSentences?.status !== "ok") throw new Error("parse");
    expect(withSentences.dashboard.reviewDueSentences).toBe(4);
    expect(reviewDueTotal(withSentences.dashboard)).toBe(7);
    const without = parseDashboard(raw);
    if (without?.status !== "ok") throw new Error("parse");
    expect(without.dashboard.reviewDueSentences).toBe(0);
    expect(reviewDueTotal(without.dashboard)).toBe(3);
    expect(parseDashboard({ ...raw, review_due_sentences: -1 })).toBeNull();
    expect(parseDashboard({ ...raw, review_due_sentences: "2" })).toBeNull();
  });

  it("홈 [복습 시작] 경로: 단어만 → 단어 복습, 문장만 → 문장 복습, 둘 다 → 복습 탭", () => {
    expect(reviewStartHref(3, 0)).toBe("/review/session/");
    expect(reviewStartHref(0, 2)).toBe("/review/sentences/");
    expect(reviewStartHref(3, 2)).toBe("/review/");
  });

  it("상태 코드", () => {
    expect(parseDashboard({ status: "not_registered" })).toEqual({ status: "not_registered" });
  });

  it("모르는 형식이면 null", () => {
    expect(parseDashboard(null)).toBeNull();
    expect(parseDashboard({ ...raw, today_words: -1 })).toBeNull();
    expect(parseDashboard({ ...raw, today: "2026-13-01" })).toBeNull();
    expect(parseDashboard({ ...raw, levels: [{ level: 9, learned: 0, total: 0 }] })).toBeNull();
    expect(parseDashboard({ ...raw, grass: [{ date: "x", count: 1 }] })).toBeNull();
  });
});

describe("학습 잔디", () => {
  it("색 단계는 4개: 0 / 1~10 / 11~20 / 21+", () => {
    expect([0, 1, 10, 11, 20, 21, 99].map(grassLevel)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });

  it("12주 × 7일, 월요일 시작, 오늘 뒤는 비운다", () => {
    const parsed = parseDashboard(raw);
    if (parsed?.status !== "ok") throw new Error("parse");
    const d = parsed.dashboard;
    const weeks = buildGrassWeeks(d.grassStart, d.today, d.grass);
    expect(weeks).toHaveLength(12);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0]?.[0]?.date).toBe("2026-09-14");
    const last = weeks[11] ?? [];
    expect(last[0]?.date).toBe("2026-11-30"); // 월
    expect(last[1]).toMatchObject({ date: "2026-12-01", count: 20, level: 2, future: false });
    expect(last[2]).toMatchObject({ date: "2026-12-02", count: 12, level: 2, label: "12월 2일 (수) · 12개 학습" });
    expect(last[3]).toMatchObject({ date: "2026-12-03", future: true, level: 0 });
    expect(last[0]?.label).toBe("11월 30일 (월) · 학습 없음");
  });

  it("진척 비율", () => {
    expect(progressPercent(10, 30)).toBe(33);
    expect(progressPercent(0, 0)).toBe(0);
    expect(progressPercent(40, 30)).toBe(100);
  });
});
