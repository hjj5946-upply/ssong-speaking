import { getSupabase } from "@/lib/supabase/client";
import {
  parseStartSession,
  parseSubmitResult,
  type AnswerPayload,
  type SessionKind,
  type StartSessionResult,
  type SubmitResult,
} from "@/lib/learn/session";

const START_RPC: Record<SessionKind, string> = {
  new: "ssong_start_session",
  review: "ssong_start_review",
};

// 진행 중인 시작 요청은 종류별로 하나만 (개발 모드 이중 실행·연타로 세션이 두 개 생기지 않게)
const pendingStart: Partial<Record<SessionKind, Promise<StartSessionResult | "error">>> = {};

// 단어 선정·보기 만들기는 서버가 한다. count 는 화면 설정값이고 서버가 1~30 으로 제한한다.
export function startSession(kind: SessionKind, count: number): Promise<StartSessionResult | "error"> {
  pendingStart[kind] ??= (async () => {
    const supabase = getSupabase();
    if (!supabase) return "error" as const;
    const { data, error } = await supabase.rpc(START_RPC[kind], { p_count: count });
    const parsed = error ? null : parseStartSession(data);
    if (!parsed) {
      console.warn("세션 시작 실패", error?.message ?? data);
      return "error" as const;
    }
    return parsed;
  })().finally(() => {
    delete pendingStart[kind];
  });
  return pendingStart[kind];
}

// 고른 보기 번호만 보낸다. 판정·기록·복습 일정은 서버가 하고 결과를 돌려준다.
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
