// 학습 화면 표시 문구 (순수 함수). 레벨·목적 이름은 onboarding/options 의 기존 표기를 그대로 쓴다.
import { levelLabel, purposeLabel, type Level, type PurposeId } from "@/lib/onboarding/options";

/** 현재 학습 설정 한 줄 표시. 예: "Lv2 · 여행 회화" */
export function studySettingText(level: Level, purpose: PurposeId): string {
  return `${levelLabel(level)} · ${purposeLabel(purpose)}`;
}

/** 목적 트랙 단어가 모자라 일상 회화(daily) 단어로 채웠을 때의 안내. 목적 이름은 칩과 같은 purposeLabel */
export function filledFromDailyNotice(purpose: PurposeId): string {
  return `${purposeLabel(purpose)} 단어가 아직 적어서 일상 회화 단어를 함께 넣었어요.`;
}
