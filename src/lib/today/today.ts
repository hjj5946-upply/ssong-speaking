// 홈 "오늘의 학습" 체크리스트: 서버 집계(ssong_get_today_progress) 응답 해석과 표시용 메타 (순수 함수).
// 완료 판정은 서버가 KST 기준으로 한다(D-018, D-075). 여기서는 응답을 확인하고 표시 모양만 만든다.
// 보너스 XP·연속 출석은 이 기능에 없다. 항목을 누르면 기존 학습 화면으로 보낸다.
import { dayNumberOf } from "@/lib/learn/day";

/** 체크리스트 항목 4개. 배열 순서가 화면 순서이고 "이어서 하기" 순서다 */
export const TODAY_ITEM_KEYS = ["review", "new_words", "sentence_quiz", "speak_build"] as const;

export type TodayItemKey = (typeof TODAY_ITEM_KEYS)[number];

export type TodayItem = { key: TodayItemKey; done: boolean };

export type TodayProgress = {
  /** 한국 날짜 "YYYY-MM-DD" (서버 판정 기준일) */
  today: string;
  /** 완료한 항목 수 */
  done: number;
  /** 전체 항목 수 (지금은 4) */
  total: number;
  allDone: boolean;
  /** 복습 대기 수(단어 + 문장 합산). 안내 문구에만 쓴다 */
  reviewDue: number;
  /** TODAY_ITEM_KEYS 와 같은 순서 */
  items: TodayItem[];
};

export type TodayProgressResult =
  | { status: "ok"; progress: TodayProgress }
  | { status: "not_registered" | "not_authenticated" };

/** 항목별 표시 문구와 이동 경로. 말하기·문장 만들기는 둘 중 하나만 해도 완료라서 말하기로 보낸다 */
export const TODAY_ITEM_META: Record<TodayItemKey, { label: string; hint: string; href: string }> = {
  review: { label: "복습", hint: "잊을 때쯤 다시 나오는 단어·문장", href: "/review/" },
  new_words: { label: "새 단어", hint: "카드로 익히고 퀴즈로 확인", href: "/learn/session/" },
  sentence_quiz: { label: "문장 퀴즈", hint: "뜻 고르기 · 빈칸 채우기", href: "/learn/sentence-quiz/" },
  speak_build: { label: "말하기 · 문장 만들기", hint: "둘 중 하나만 해도 완료", href: "/learn/speaking/" },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/**
 * 서버 응답을 해석한다. 모양이 다르면 null (화면은 카드를 숨긴다).
 * 항목은 TODAY_ITEM_KEYS 와 같은 개수·같은 순서여야 한다.
 */
export function parseTodayProgress(raw: unknown): TodayProgressResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "not_registered" || status === "not_authenticated") return { status };
  if (status !== "ok") return null;
  const { today, done, total, all_done: allDone, review_due: reviewDue } = raw;
  if (typeof today !== "string" || dayNumberOf(today) === null) return null;
  if (!isCount(done) || !isCount(total) || !isCount(reviewDue)) return null;
  if (typeof allDone !== "boolean") return null;
  if (!Array.isArray(raw.items) || raw.items.length !== TODAY_ITEM_KEYS.length) return null;
  const items: TodayItem[] = [];
  for (const [i, key] of TODAY_ITEM_KEYS.entries()) {
    const item = raw.items[i];
    if (!isRecord(item) || item.key !== key || typeof item.done !== "boolean") return null;
    items.push({ key, done: item.done });
  }
  // 집계와 항목이 어긋나면(서버 계산과 다르면) 믿지 않는다
  if (total !== items.length) return null;
  if (done !== items.filter((item) => item.done).length) return null;
  if (allDone !== (done === total)) return null;
  return { status: "ok", progress: { today, done, total, allDone, reviewDue, items } };
}

/** [이어서 하기] 목적지: 첫 미완료 항목. 모두 끝냈으면 null (버튼을 숨긴다) */
export function nextTodayHref(progress: TodayProgress): string | null {
  const next = progress.items.find((item) => !item.done);
  return next ? TODAY_ITEM_META[next.key].href : null;
}

/** 진행률(0~100, 정수). 항목이 없으면 0 */
export function todayPercent(progress: TodayProgress): number {
  if (progress.total <= 0) return 0;
  return Math.min(100, Math.round((progress.done / progress.total) * 100));
}
