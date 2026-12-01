import { getSupabase } from "@/lib/supabase/client";
import { startOfKstDay } from "@/lib/learn/day";
import {
  parseStartSession,
  parseSubmitResult,
  type AnswerPayload,
  type StartSessionResult,
  type SubmitResult,
} from "@/lib/learn/session";

// 진행 중인 시작 요청은 하나만 (개발 모드 이중 실행·연타로 세션이 두 개 생기지 않게)
let pendingStart: Promise<StartSessionResult | "error"> | null = null;

// 신규 단어 선정은 서버가 한다. count 는 화면 설정값(DAILY_NEW_WORDS)이고 서버가 1~30 으로 제한한다.
export function startSession(count: number): Promise<StartSessionResult | "error"> {
  pendingStart ??= (async () => {
    const supabase = getSupabase();
    if (!supabase) return "error" as const;
    const { data, error } = await supabase.rpc("ssong_start_session", { p_count: count });
    const parsed = error ? null : parseStartSession(data);
    if (!parsed) {
      console.warn("학습 시작 실패", error?.message ?? data);
      return "error" as const;
    }
    return parsed;
  })().finally(() => {
    pendingStart = null;
  });
  return pendingStart;
}

export async function submitAnswers(sessionId: string, answers: AnswerPayload): Promise<SubmitResult | "error"> {
  const supabase = getSupabase();
  if (!supabase) return "error";
  const { data, error } = await supabase.rpc("ssong_submit_answers", {
    p_session_id: sessionId,
    p_answers: answers,
  });
  const parsed = error ? null : parseSubmitResult(data);
  if (!parsed) {
    console.warn("답안 제출 실패", error?.message ?? data);
    return "error";
  }
  return parsed;
}

// 오늘(한국 시간 자정 이후) 학습한 단어 수. 기기 시간대와 무관. RLS 로 본인 기록만 센다.
export async function fetchTodayCount(userId: string, now: Date = new Date()): Promise<number | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { count, error } = await supabase
    .from("ssong_study_logs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("answered_at", startOfKstDay(now).toISOString());
  if (error) {
    console.warn("오늘 학습 수 조회 실패", error.message);
    return null;
  }
  return count ?? 0;
}
