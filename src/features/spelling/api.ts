import { getSupabase } from "@/lib/supabase/client";
import {
  parseAnswerSpelling,
  parseFinishSpelling,
  parseStartSpelling,
  type AnswerSpellingResult,
  type FinishSpellingResult,
  type StartSpellingResult,
} from "@/lib/spelling/session";

// 진행 중인 시작 요청은 하나만 (개발 모드 이중 실행·연타로 세션이 두 개 생기지 않게)
let pendingStart: Promise<StartSpellingResult | "error"> | null = null;

// 단어 선정은 서버가 한다(학습 설정의 언어·레벨·목적, 배운 단어 중 상자가 낮은 것 우선). 정답 단어는 응답에 없다.
export function startSpelling(): Promise<StartSpellingResult | "error"> {
  pendingStart ??= (async () => {
    const supabase = getSupabase();
    if (!supabase) return "error" as const;
    const { data, error } = await supabase.rpc("ssong_start_spelling");
    const parsed = error ? null : parseStartSpelling(data);
    if (!parsed) {
      console.warn("철자 쓰기 시작 실패", error?.message ?? data);
      return "error" as const;
    }
    return parsed;
  })().finally(() => {
    pendingStart = null;
  });
  return pendingStart;
}

// 입력한 글자만 보낸다. 채점은 서버가 하고, 입력한 글자는 저장되지 않는다. 같은 문항을 다시 보내도 첫 결과가 돌아온다.
export async function answerSpelling(sessionId: string, ord: number, text: string): Promise<AnswerSpellingResult | "error"> {
  const supabase = getSupabase();
  if (!supabase) return "error";
  const { data, error } = await supabase.rpc("ssong_answer_spelling", {
    p_session_id: sessionId,
    p_ord: ord,
    p_answer: text,
  });
  const parsed = error ? null : parseAnswerSpelling(data);
  if (!parsed) {
    console.warn("철자 쓰기 답변 실패", error?.message ?? data);
    return "error";
  }
  return parsed;
}

// 세트 마감. XP·하루 상한은 서버가 정한다. 이미 마감된 세트는 저장된 결과가 돌아온다(멱등).
export async function finishSpelling(sessionId: string): Promise<FinishSpellingResult | "error"> {
  const supabase = getSupabase();
  if (!supabase) return "error";
  const { data, error } = await supabase.rpc("ssong_finish_spelling", { p_session_id: sessionId });
  const parsed = error ? null : parseFinishSpelling(data);
  if (!parsed) {
    console.warn("철자 쓰기 마감 실패", error?.message ?? data);
    return "error";
  }
  return parsed;
}
