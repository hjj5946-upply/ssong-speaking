import { getSupabase } from "@/lib/supabase/client";
import {
  parseAnswerBuild,
  parseFinishBuild,
  parseStartBuild,
  type AnswerBuildResult,
  type FinishBuildResult,
  type StartBuildResult,
} from "@/lib/build/session";

// 진행 중인 시작 요청은 하나만 (개발 모드 이중 실행·연타로 세션이 두 개 생기지 않게)
let pendingStart: Promise<StartBuildResult | "error"> | null = null;

// 문장 선정·조각 섞기는 서버가 한다(사용자 학습 설정의 레벨·목적). 정답은 응답에 없다.
export function startBuild(): Promise<StartBuildResult | "error"> {
  pendingStart ??= (async () => {
    const supabase = getSupabase();
    if (!supabase) return "error" as const;
    const { data, error } = await supabase.rpc("ssong_start_build");
    const parsed = error ? null : parseStartBuild(data);
    if (!parsed) {
      console.warn("문장 만들기 시작 실패", error?.message ?? data);
      return "error" as const;
    }
    return parsed;
  })().finally(() => {
    pendingStart = null;
  });
  return pendingStart;
}

// 고른 조각 id 순서만 보낸다. 정오 판정은 서버가 한다. 같은 요청을 다시 보내도 첫 결과가 돌아온다.
export async function answerBuild(sessionId: string, ord: number, order: number[]): Promise<AnswerBuildResult | "error"> {
  const supabase = getSupabase();
  if (!supabase) return "error";
  const { data, error } = await supabase.rpc("ssong_answer_build", {
    p_session_id: sessionId,
    p_ord: ord,
    p_order: order,
  });
  const parsed = error ? null : parseAnswerBuild(data);
  if (!parsed) {
    console.warn("문장 만들기 답변 실패", error?.message ?? data);
    return "error";
  }
  return parsed;
}

// 세트 마감. XP·하루 상한은 서버가 정한다. 이미 마감된 세트는 저장된 결과가 돌아온다(멱등).
export async function finishBuild(sessionId: string): Promise<FinishBuildResult | "error"> {
  const supabase = getSupabase();
  if (!supabase) return "error";
  const { data, error } = await supabase.rpc("ssong_finish_build", { p_session_id: sessionId });
  const parsed = error ? null : parseFinishBuild(data);
  if (!parsed) {
    console.warn("문장 만들기 마감 실패", error?.message ?? data);
    return "error";
  }
  return parsed;
}
