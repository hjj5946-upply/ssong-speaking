// 홈 대시보드: 서버 집계(ssong_get_dashboard) 응답 해석과 학습 잔디 배치 (순수 함수).
// 집계는 서버가 한다. 여기서는 표시용 모양만 만든다.
import { isLangId, isLevel, type LangId, type Level } from "@/lib/onboarding/options";
import { dayNumberOf, isoDateOf, koreanDateLabel } from "@/lib/learn/day";
import { parseEffort, type Effort } from "@/lib/gamification/gamification";

export type LevelProgress = { level: Level; learned: number; total: number };

export type Dashboard = {
  lang: LangId;
  /** 한국 날짜 "YYYY-MM-DD" */
  today: string;
  todayWords: number;
  /** 오늘 복습할 단어 수 */
  reviewDue: number;
  /** 오늘 복습할 문장 수 (M9-A). 서버가 보내지 않으면 0 */
  reviewDueSentences: number;
  learnedWords: number;
  levels: LevelProgress[];
  /** 잔디 첫 날(월요일) */
  grassStart: string;
  /** 날짜별 학습한 단어 수 + 말하기로 연습한 문장 수 + 문장 만들기·문장 퀴즈로 푼 문장 수 (서버 집계, 0인 날은 없음) */
  grass: Map<string, number>;
  /** XP·연속 출석 (M3). 서버가 보내지 않으면 null */
  effort: Effort | null;
};

export type DashboardResult =
  | { status: "ok"; dashboard: Dashboard }
  | { status: "not_registered" | "not_authenticated" };

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && dayNumberOf(value) !== null;
}

export function parseDashboard(raw: unknown): DashboardResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "not_registered" || status === "not_authenticated") return { status };
  if (status !== "ok") return null;
  const { lang, today, today_words: todayWords, review_due: reviewDue, learned_words: learnedWords } = raw;
  if (!isLangId(lang) || !isDate(today) || !isDate(raw.grass_start)) return null;
  if (!isCount(todayWords) || !isCount(reviewDue) || !isCount(learnedWords)) return null;
  // M9-A 에서 추가한 필드: 마이그레이션 적용 전 서버(필드 없음)는 0 으로 본다. 있으면 형식을 확인한다
  const reviewDueSentences = raw.review_due_sentences === undefined ? 0 : raw.review_due_sentences;
  if (!isCount(reviewDueSentences)) return null;
  if (!Array.isArray(raw.levels) || !Array.isArray(raw.grass)) return null;
  const levels: LevelProgress[] = [];
  for (const item of raw.levels) {
    if (!isRecord(item) || !isLevel(item.level) || !isCount(item.learned) || !isCount(item.total)) return null;
    levels.push({ level: item.level, learned: item.learned, total: item.total });
  }
  const grass = new Map<string, number>();
  for (const item of raw.grass) {
    if (!isRecord(item) || !isDate(item.date) || !isCount(item.count)) return null;
    grass.set(item.date, item.count);
  }
  return {
    status: "ok",
    dashboard: {
      lang,
      today,
      todayWords,
      reviewDue,
      reviewDueSentences,
      learnedWords,
      levels,
      grassStart: raw.grass_start,
      grass,
      effort: parseEffort(raw),
    },
  };
}

// ---- 학습 잔디 ----

/** 잔디 색 단계 (0 = 없음). 단계는 4개: 0 / 1~10 / 11~20 / 21 이상 */
export type GrassLevel = 0 | 1 | 2 | 3;

export const GRASS_LEGEND: { level: GrassLevel; label: string }[] = [
  { level: 0, label: "0" },
  { level: 1, label: "1~10" },
  { level: 2, label: "11~20" },
  { level: 3, label: "21+" },
];

export function grassLevel(count: number): GrassLevel {
  if (count <= 0) return 0;
  if (count <= 10) return 1;
  if (count <= 20) return 2;
  return 3;
}

export type GrassCell = {
  date: string;
  count: number;
  level: GrassLevel;
  /** 오늘 이후(아직 오지 않은 날): 칸만 비워 둔다 */
  future: boolean;
  /** 화면 읽기 프로그램·탭 표시용: "12월 2일 (수) · 10개 학습" */
  label: string;
};

export const GRASS_WEEKS = 12;

/** 주(월~일) 단위 열 배열. grassStart(월요일)부터 12주, 오늘 뒤의 날은 future */
export function buildGrassWeeks(grassStart: string, today: string, grass: ReadonlyMap<string, number>): GrassCell[][] {
  const start = dayNumberOf(grassStart);
  const end = dayNumberOf(today);
  if (start === null || end === null) return [];
  const weeks: GrassCell[][] = [];
  for (let w = 0; w < GRASS_WEEKS; w += 1) {
    const week: GrassCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const day = start + w * 7 + d;
      const date = isoDateOf(day);
      const count = grass.get(date) ?? 0;
      const future = day > end;
      week.push({
        date,
        count,
        level: future ? 0 : grassLevel(count),
        future,
        label: future ? koreanDateLabel(day) : `${koreanDateLabel(day)} · ${count > 0 ? `${count}개 학습` : "학습 없음"}`,
      });
    }
    weeks.push(week);
  }
  return weeks;
}

/** 진척 비율(0~100, 정수). 전체가 0이면 0 */
export function progressPercent(learned: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((learned / total) * 100));
}

/** 홈 복습 알림: 단어 + 문장 합산 */
export function reviewDueTotal(dashboard: Pick<Dashboard, "reviewDue" | "reviewDueSentences">): number {
  return dashboard.reviewDue + dashboard.reviewDueSentences;
}

/** 홈 복습 카드의 [복습 시작] 이동 경로: 한쪽만 있으면 바로 그 복습, 둘 다 있으면 복습 탭에서 고른다 */
export function reviewStartHref(words: number, sentences: number): string {
  if (sentences <= 0) return "/review/session/";
  if (words <= 0) return "/review/sentences/";
  return "/review/";
}
