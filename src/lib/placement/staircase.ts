// 짧은 레벨 테스트의 출제·결과 계산 (화면과 분리된 순수 함수).
// 알고리즘은 PlacementAlgorithm 인터페이스 뒤에 두어 나중에 교체할 수 있다.
import { MAX_LEVEL, MIN_LEVEL, type Level } from "@/lib/onboarding/options";

/** 한 문항의 출제 레벨과 정답 여부 ("모르겠어요"는 오답과 같다) */
export type PlacementAnswer = { level: Level; correct: boolean };

export interface PlacementAlgorithm {
  /** 총 문항 수 (진행 표시용) */
  readonly totalQuestions: number;
  /** 지금까지의 기록으로 다음 문항 레벨을 정한다. 끝났으면 null */
  nextLevel(history: readonly PlacementAnswer[]): Level | null;
  /** 테스트가 끝난 뒤 추천 레벨 */
  result(history: readonly PlacementAnswer[]): Level;
}

export type StaircaseOptions = {
  totalQuestions: number;
  startLevel: Level;
  /** 결과 계산에 쓰는 마지막 문항 수 */
  resultWindow: number;
};

export const DEFAULT_STAIRCASE: StaircaseOptions = {
  totalQuestions: 8,
  startLevel: 2,
  resultWindow: 4,
};

export function clampLevel(value: number): Level {
  const clamped = Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.trunc(value)));
  return clamped as Level;
}

// 계단식: 시작 레벨에서 출발, 정답이면 +1, 오답이면 -1 (0~5 범위 고정).
// 결과: 마지막 resultWindow 문항의 출제 레벨 평균을 내림.
export function createStaircase(options: StaircaseOptions = DEFAULT_STAIRCASE): PlacementAlgorithm {
  const { totalQuestions, startLevel, resultWindow } = options;
  return {
    totalQuestions,
    nextLevel(history) {
      if (history.length >= totalQuestions) return null;
      const last = history[history.length - 1];
      if (!last) return startLevel;
      return clampLevel(last.level + (last.correct ? 1 : -1));
    },
    result(history) {
      const recent = history.slice(-resultWindow);
      if (recent.length === 0) return startLevel;
      const sum = recent.reduce((total, answer) => total + answer.level, 0);
      return clampLevel(Math.floor(sum / recent.length));
    },
  };
}
