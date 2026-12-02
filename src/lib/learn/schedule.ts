// 세트 결과 화면의 "다음 복습 예정" 요약 (표시만. 일정 계산은 서버 ssong_srs_next 가 한다)
import { kstDayNumber } from "./day";

export type ScheduleGroup = { key: number; label: string; count: number };

/** 상자 0 = 다음 복습 세트에 바로 다시 나오는 단어 */
const AGAIN_KEY = -1;

function labelOf(key: number): string {
  if (key === AGAIN_KEY) return "바로 다시";
  if (key <= 0) return "오늘";
  if (key === 1) return "내일";
  return `${key}일 뒤`;
}

/** 단어별 복습 상태 → 가까운 순 묶음 (한국 날짜 기준 며칠 뒤인지) */
export function summarizeSchedule(
  items: readonly { box: number; dueAt: Date }[],
  now: Date,
): ScheduleGroup[] {
  const today = kstDayNumber(now);
  const counts = new Map<number, number>();
  for (const item of items) {
    const key = item.box === 0 ? AGAIN_KEY : Math.max(kstDayNumber(item.dueAt) - today, 0);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a - b)
    .map(([key, count]) => ({ key, label: labelOf(key), count }));
}
