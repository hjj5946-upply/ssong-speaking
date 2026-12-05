// 홈 "오늘의 학습" 체크리스트 응답 해석과 [이어서 하기] 목적지 (M9-B-2)
import { describe, expect, it } from "vitest";
import {
  TODAY_ITEM_KEYS,
  TODAY_ITEM_META,
  nextTodayHref,
  parseTodayProgress,
  todayPercent,
  type TodayItemKey,
} from "./today";

/** 서버 응답 모양 그대로 만든다 */
const raw = (done: TodayItemKey[], extra: Record<string, unknown> = {}) => ({
  status: "ok",
  today: "2026-12-05",
  done: done.length,
  total: 4,
  all_done: done.length === 4,
  review_due: 0,
  items: TODAY_ITEM_KEYS.map((key) => ({ key, done: done.includes(key) })),
  ...extra,
});

const ok = (value: unknown) => {
  const parsed = parseTodayProgress(value);
  expect(parsed?.status).toBe("ok");
  if (parsed?.status !== "ok") throw new Error("ok 아님");
  return parsed.progress;
};

describe("오늘의 학습 응답 해석", () => {
  it("항목 4개를 순서대로 읽고 완료 수를 그대로 쓴다", () => {
    const progress = ok(raw(["review", "new_words"]));
    expect(progress.today).toBe("2026-12-05");
    expect(progress.done).toBe(2);
    expect(progress.total).toBe(4);
    expect(progress.allDone).toBe(false);
    expect(progress.items.map((i) => i.key)).toEqual(["review", "new_words", "sentence_quiz", "speak_build"]);
    expect(progress.items.map((i) => i.done)).toEqual([true, true, false, false]);
  });

  it("네 개를 모두 끝내면 allDone", () => {
    const progress = ok(raw([...TODAY_ITEM_KEYS]));
    expect(progress.done).toBe(4);
    expect(progress.allDone).toBe(true);
  });

  it("아무것도 안 했으면 0/4", () => {
    const progress = ok(raw([]));
    expect(progress.done).toBe(0);
    expect(progress.allDone).toBe(false);
  });

  it("복습 대기 수를 읽는다", () => {
    expect(ok(raw([], { review_due: 17 })).reviewDue).toBe(17);
  });

  it("가입·로그인 상태 코드는 그대로 돌려준다", () => {
    expect(parseTodayProgress({ status: "not_registered" })).toEqual({ status: "not_registered" });
    expect(parseTodayProgress({ status: "not_authenticated" })).toEqual({ status: "not_authenticated" });
  });

  it("모양이 다른 응답은 null (화면은 카드를 숨긴다)", () => {
    expect(parseTodayProgress(null)).toBeNull();
    expect(parseTodayProgress(undefined)).toBeNull();
    expect(parseTodayProgress("ok")).toBeNull();
    expect(parseTodayProgress([])).toBeNull();
    expect(parseTodayProgress({})).toBeNull();
    expect(parseTodayProgress({ status: "weird" })).toBeNull();
    // 날짜 형식
    expect(parseTodayProgress(raw([], { today: "2026-13-40" }))).toBeNull();
    expect(parseTodayProgress(raw([], { today: 20261205 }))).toBeNull();
    // 수치 형식
    expect(parseTodayProgress(raw([], { review_due: -1 }))).toBeNull();
    expect(parseTodayProgress(raw([], { review_due: 1.5 }))).toBeNull();
    expect(parseTodayProgress(raw([], { done: "0" }))).toBeNull();
    expect(parseTodayProgress(raw([], { all_done: "false" }))).toBeNull();
  });

  it("항목 목록이 어긋나면 null (개수·키·순서·형식)", () => {
    expect(parseTodayProgress(raw([], { items: [] }))).toBeNull();
    expect(parseTodayProgress(raw([], { items: raw([]).items.slice(0, 3) }))).toBeNull();
    expect(parseTodayProgress(raw([], { items: "nope" }))).toBeNull();
    // 순서가 다르면 거부한다 (화면 순서이자 [이어서 하기] 순서이므로)
    expect(parseTodayProgress(raw([], { items: [...raw([]).items].reverse() }))).toBeNull();
    // 모르는 키
    expect(
      parseTodayProgress(raw([], { items: raw([]).items.map((i, n) => (n === 0 ? { key: "listening", done: false } : i)) })),
    ).toBeNull();
    // done 이 boolean 이 아니면
    expect(
      parseTodayProgress(raw([], { items: raw([]).items.map((i, n) => (n === 0 ? { key: i.key, done: 1 } : i)) })),
    ).toBeNull();
  });

  it("집계와 항목이 어긋나면 믿지 않는다", () => {
    // done 이 항목과 다름
    expect(parseTodayProgress(raw(["review"], { done: 3 }))).toBeNull();
    // total 이 항목 수와 다름
    expect(parseTodayProgress(raw(["review"], { total: 5 }))).toBeNull();
    // all_done 이 done === total 과 다름
    expect(parseTodayProgress(raw(["review"], { all_done: true }))).toBeNull();
    expect(parseTodayProgress(raw([...TODAY_ITEM_KEYS], { all_done: false }))).toBeNull();
  });
});

describe("[이어서 하기] 목적지", () => {
  it("첫 미완료 항목으로 보낸다", () => {
    expect(nextTodayHref(ok(raw([])))).toBe("/review/");
    expect(nextTodayHref(ok(raw(["review"])))).toBe("/learn/session/");
    expect(nextTodayHref(ok(raw(["review", "new_words"])))).toBe("/learn/sentence-quiz/");
    expect(nextTodayHref(ok(raw(["review", "new_words", "sentence_quiz"])))).toBe("/learn/speaking/");
  });

  it("앞 항목을 건너뛰고 뒷 항목만 했어도 첫 미완료로 보낸다", () => {
    expect(nextTodayHref(ok(raw(["speak_build"])))).toBe("/review/");
    expect(nextTodayHref(ok(raw(["new_words", "sentence_quiz", "speak_build"])))).toBe("/review/");
  });

  it("모두 끝냈으면 null (버튼을 숨긴다)", () => {
    expect(nextTodayHref(ok(raw([...TODAY_ITEM_KEYS])))).toBeNull();
  });

  it("모든 항목의 이동 경로는 기존 학습·복습 화면이다", () => {
    expect(TODAY_ITEM_KEYS.map((key) => TODAY_ITEM_META[key].href)).toEqual([
      "/review/",
      "/learn/session/",
      "/learn/sentence-quiz/",
      "/learn/speaking/",
    ]);
    for (const key of TODAY_ITEM_KEYS) {
      expect(TODAY_ITEM_META[key].label.length, key).toBeGreaterThan(0);
      expect(TODAY_ITEM_META[key].hint.length, key).toBeGreaterThan(0);
    }
  });
});

describe("진행률", () => {
  it("완료 수 / 전체 수를 백분율로", () => {
    expect(todayPercent(ok(raw([])))).toBe(0);
    expect(todayPercent(ok(raw(["review"])))).toBe(25);
    expect(todayPercent(ok(raw(["review", "new_words"])))).toBe(50);
    expect(todayPercent(ok(raw([...TODAY_ITEM_KEYS])))).toBe(100);
  });

  it("항목이 없으면 0 (0으로 나누지 않는다)", () => {
    expect(todayPercent({ today: "2026-12-05", done: 0, total: 0, allDone: true, reviewDue: 0, items: [] })).toBe(0);
  });
});
