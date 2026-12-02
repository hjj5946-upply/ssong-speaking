// 말하기 채점 미리보기 (순수 함수). 화면에 결과를 바로 보여 주기 위한 "표시용 추정 점수"다.
// 최종 점수·통과 여부·XP 는 서버(ssong_speaking_score, ssong_submit_speaking)가 정하고, 화면은 서버 응답을 따른다.
// 규칙은 서버 SQL 과 같아야 한다 → 공용 벡터(scoreVectors.json)로 양쪽(score.test.ts, speaking.db.test.ts)에서 검증한다.
//
// 정규화: 아포스트로피(' ’ ‘ ` ´ ʼ) 삭제 → 영문·숫자 외 문자는 공백 → 소문자 → 단어로 나눔 → 0~20 숫자는 영어 단어로
// 점수: 최장 공통 부분수열(LCS, 순서 고려) 길이 / max(정답 단어 수, 말한 단어 수) × 100, 반올림 정수. 하나라도 비면 0.
// (말하기 실험 화면의 src/lib/similarity 는 아포스트로피를 남기고 숫자를 바꾸지 않는 다른 규칙이라 따로 둔다.)

/** 통과 점수 (서버 ssong_speaking_rules().pass_score 와 같은 값) */
export const SPEAKING_PASS_SCORE = 70;

const NUMBER_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
] as const;

export function normalizeSpeech(text: string): string[] {
  return text
    .replace(/['’‘`´ʼ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .toLowerCase()
    .trim()
    .split(" ")
    .filter((word) => word.length > 0)
    .map((word) => {
      if (/^[0-9]{1,2}$/.test(word)) {
        const n = Number(word);
        if (n <= 20) return NUMBER_WORDS[n] as string;
      }
      return word;
    });
}

function lcsLength(a: readonly string[], b: readonly string[]): number {
  let prev = new Array<number>(b.length + 1).fill(0);
  for (const word of a) {
    const cur = new Array<number>(b.length + 1).fill(0);
    for (let j = 0; j < b.length; j += 1) {
      cur[j + 1] = word === b[j] ? (prev[j] as number) + 1 : Math.max(prev[j + 1] as number, cur[j] as number);
    }
    prev = cur;
  }
  return prev[b.length] as number;
}

/** 0~100 정수 */
export function speakingScore(target: string, spoken: string): number {
  const a = normalizeSpeech(target);
  const b = normalizeSpeech(spoken);
  if (a.length === 0 || b.length === 0) return 0;
  return Math.round((100 * lcsLength(a, b)) / Math.max(a.length, b.length));
}

export function isSpeakingPass(score: number): boolean {
  return score >= SPEAKING_PASS_SCORE;
}
