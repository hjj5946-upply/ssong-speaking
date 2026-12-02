import { studySettingText } from "@/lib/learn/display";
import type { Level, PurposeId } from "@/lib/onboarding/options";

// 현재 학습 설정 작은 표시 ("Lv2 · 여행 회화"). 오늘의 학습 카드와 세션 화면이 같이 쓴다.
// 의미는 글자로 전달하고, 색(토큰)은 꾸밈만 한다.
export function StudySettingTag({ level, purpose }: { level: Level; purpose: PurposeId }) {
  return (
    <p className="study-setting">
      <span className="sr-only">현재 학습 설정: </span>
      <span className="chip chip-info">{studySettingText(level, purpose)}</span>
    </p>
  );
}
