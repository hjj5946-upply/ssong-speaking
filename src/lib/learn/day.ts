// "오늘"의 기준: 한국 시간(KST, UTC+9, 서머타임 없음) 자정. 기기 시간대와 무관하게 같다.
// 서버(SQL)는 같은 기준으로 Asia/Seoul 을 쓴다.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** now 가 속한 한국 날짜의 자정(0시) 시각 */
export function startOfKstDay(now: Date): Date {
  const kst = now.getTime() + KST_OFFSET_MS;
  return new Date(Math.floor(kst / DAY_MS) * DAY_MS - KST_OFFSET_MS);
}

/** 한국 날짜를 1970-01-01 부터 센 날 수로 (날짜 차이 계산용) */
export function kstDayNumber(date: Date): number {
  return Math.floor((date.getTime() + KST_OFFSET_MS) / DAY_MS);
}

/** "YYYY-MM-DD"(날짜만) → 날 수. 형식이 틀리면 null */
export function dayNumberOf(isoDate: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(t);
  if (d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return null;
  return t / DAY_MS;
}

/** 날 수 → "YYYY-MM-DD" */
export function isoDateOf(dayNumber: number): string {
  return new Date(dayNumber * DAY_MS).toISOString().slice(0, 10);
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** 날 수 → 요일 번호(0 = 일요일) */
export function weekdayOf(dayNumber: number): number {
  return new Date(dayNumber * DAY_MS).getUTCDay();
}

/** 날 수 → "12월 2일 (수)" */
export function koreanDateLabel(dayNumber: number): string {
  const d = new Date(dayNumber * DAY_MS);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WEEKDAYS[d.getUTCDay()]})`;
}
