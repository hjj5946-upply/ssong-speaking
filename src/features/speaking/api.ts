import { getSupabase } from "@/lib/supabase/client";
import {
  parseStartSpeaking,
  parseSubmitSpeaking,
  type SpeakingPayload,
  type StartSpeakingResult,
  type SubmitSpeakingResult,
} from "@/lib/speaking/session";

// 진행 중인 시작 요청은 하나만 (개발 모드 이중 실행·연타로 세션이 두 개 생기지 않게)
let pendingStart: Promise<StartSpeakingResult | "error"> | null = null;

// 문장 선정은 서버가 한다(사용자 학습 설정의 레벨·목적).
export function startSpeaking(): Promise<StartSpeakingResult | "error"> {
  pendingStart ??= (async () => {
    const supabase = getSupabase();
    if (!supabase) return "error" as const;
    const { data, error } = await supabase.rpc("ssong_start_speaking");
    const parsed = error ? null : parseStartSpeaking(data);
    if (!parsed) {
      console.warn("말하기 시작 실패", error?.message ?? data);
      return "error" as const;
    }
    return parsed;
  })().finally(() => {
    pendingStart = null;
  });
  return pendingStart;
}

// 문장별 인식 텍스트 또는 자기 평가 결과만 보낸다. 채점·통과·XP·하루 상한은 서버가 정한다.
export async function submitSpeaking(
  sessionId: string,
  results: SpeakingPayload,
): Promise<SubmitSpeakingResult | "error"> {
  const supabase = getSupabase();
  if (!supabase) return "error";
  const { data, error } = await supabase.rpc("ssong_submit_speaking", {
    p_session_id: sessionId,
    p_results: results,
  });
  const parsed = error ? null : parseSubmitSpeaking(data);
  if (!parsed) {
    console.warn("말하기 제출 실패", error?.message ?? data);
    return "error";
  }
  return parsed;
}
