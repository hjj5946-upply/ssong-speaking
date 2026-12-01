// "오늘"의 기준: 한국 시간(KST, UTC+9, 서머타임 없음) 자정. 기기 시간대와 무관하게 같다.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** now 가 속한 한국 날짜의 자정(0시) 시각 */
export function startOfKstDay(now: Date): Date {
  const kst = now.getTime() + KST_OFFSET_MS;
  return new Date(Math.floor(kst / DAY_MS) * DAY_MS - KST_OFFSET_MS);
}
