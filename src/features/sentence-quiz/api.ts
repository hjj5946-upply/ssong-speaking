import { getSupabase } from "@/lib/supabase/client";
import {
  parseAnswerSentenceQuiz,
  parseFinishSentenceQuiz,
  parseStartSentenceQuiz,
  type AnswerSentenceQuizResult,
  type FinishSentenceQuizResult,
  type SentenceQuizKind,
  type StartSentenceQuizResult,
} from "@/lib/sentenceQuiz/session";

const START_RPC: Record<SentenceQuizKind, string> = {
  quiz: "ssong_start_sentence_quiz",
  review: "ssong_start_sentence_review",
};

// 종류별로 진행 중인 시작 요청은 하나만 (개발 모드 이중 실행·연타로 세션이 두 개 생기지 않게)
const pendingStart: Partial<Record<SentenceQuizKind, Promise<StartSentenceQuizResult | "error">>> = {};

// 문장 선정·문항 만들기는 서버가 한다(퀴즈: 학습 설정의 레벨·목적, 복습: 오늘 복습할 문장). 정답은 응답에 없다.
export function startSentenceQuiz(kind: SentenceQuizKind): Promise<StartSentenceQuizResult | "error"> {
  pendingStart[kind] ??= (async () => {
    const supabase = getSupabase();
    if (!supabase) return "error" as const;
    const { data, error } = await supabase.rpc(START_RPC[kind]);
    const parsed = error ? null : parseStartSentenceQuiz(data);
    if (!parsed) {
      console.warn("문장 퀴즈 시작 실패", error?.message ?? data);
      return "error" as const;
    }
    return parsed;
  })().finally(() => {
    delete pendingStart[kind];
  });
  return pendingStart[kind];
}

// 고른 보기 번호만 보낸다. 정오 판정·복습 기록은 서버가 한다. 같은 요청을 다시 보내도 첫 결과가 돌아온다.
export async function answerSentenceQuiz(
  sessionId: string,
  ord: number,
  choice: number,
  choiceCount: number,
): Promise<AnswerSentenceQuizResult | "error"> {
  const supabase = getSupabase();
  if (!supabase) return "error";
  const { data, error } = await supabase.rpc("ssong_answer_sentence_quiz", {
    p_session_id: sessionId,
    p_ord: ord,
    p_choice: choice,
  });
  const parsed = error ? null : parseAnswerSentenceQuiz(data, choiceCount);
  if (!parsed) {
    console.warn("문장 퀴즈 답변 실패", error?.message ?? data);
    return "error";
  }
  return parsed;
}

// 세트 마감. XP·하루 상한은 서버가 정한다. 이미 마감된 세트는 저장된 결과가 돌아온다(멱등).
export async function finishSentenceQuiz(sessionId: string): Promise<FinishSentenceQuizResult | "error"> {
  const supabase = getSupabase();
  if (!supabase) return "error";
  const { data, error } = await supabase.rpc("ssong_finish_sentence_quiz", { p_session_id: sessionId });
  const parsed = error ? null : parseFinishSentenceQuiz(data);
  if (!parsed) {
    console.warn("문장 퀴즈 마감 실패", error?.message ?? data);
    return "error";
  }
  return parsed;
}
