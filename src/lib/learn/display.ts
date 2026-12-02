// 학습 화면 표시 문구 (순수 함수). 레벨·목적 이름은 onboarding/options 의 기존 표기를 그대로 쓴다.
import { BLANK_MARK, type QuizType } from "@/lib/learn/session";
import { levelLabel, purposeLabel, type Level, type PurposeId } from "@/lib/onboarding/options";

/** 현재 학습 설정 한 줄 표시. 예: "Lv2 · 여행 회화" */
export function studySettingText(level: Level, purpose: PurposeId): string {
  return `${levelLabel(level)} · ${purposeLabel(purpose)}`;
}

/** 목적 트랙 단어가 모자라 일상 회화(daily) 단어로 채웠을 때의 안내. 목적 이름은 칩과 같은 purposeLabel */
export function filledFromDailyNotice(purpose: PurposeId): string {
  return `${purposeLabel(purpose)} 단어가 아직 적어서 일상 회화 단어를 함께 넣었어요.`;
}

/** 퀴즈 유형별 문제 제목 */
export const QUIZ_TITLE: Record<QuizType, string> = {
  meaning_choice: "뜻을 골라 보세요",
  word_choice: "알맞은 단어를 골라 보세요",
  sentence_blank: "빈칸에 들어갈 단어를 골라 보세요",
};

/** 빈칸 예문을 글자 조각과 빈칸 자리로 나눈다. 예: "I eat an ____." → ["I eat an ", null, "."] (null = 빈칸) */
export function splitBlank(sentence: string): (string | null)[] {
  const parts: (string | null)[] = [];
  sentence.split(BLANK_MARK).forEach((text, index) => {
    if (index > 0) parts.push(null);
    if (text) parts.push(text);
  });
  return parts;
}
