export interface WordMatch {
  word: string;
  matched: boolean;
}

export interface SentenceComparison {
  /** 0~1. 일치한 단어 수 / max(정답 단어 수, 말한 단어 수) */
  score: number;
  /** 정답 문장의 단어별 일치 여부 */
  reference: WordMatch[];
  /** 정답에 없는데 말한 단어 */
  extraWords: string[];
  matchedCount: number;
}

/**
 * 비교용으로 문장을 단어 배열로 만든다.
 * 소문자로 바꾸고 구두점을 없애며, 줄임말의 작은따옴표(don't)는 남긴다.
 * 한계: 숫자와 영단어("2" / "two"), 영어 외 문자는 같게 취급하지 않는다.
 */
export function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^'+|'+$/g, ""))
    .filter((word) => word.length > 0);
}

/**
 * 정답 문장과 인식된 문장을 단어 단위로 비교한다.
 * 최장 공통 부분수열(LCS)로 순서를 지킨 일치만 인정한다.
 */
export function compareSentences(reference: string, spoken: string): SentenceComparison {
  const ref = normalizeWords(reference);
  const hyp = normalizeWords(spoken);

  if (ref.length === 0 || hyp.length === 0) {
    return {
      score: 0,
      reference: ref.map((word) => ({ word, matched: false })),
      extraWords: hyp,
      matchedCount: 0,
    };
  }

  // dp[i][j] = ref[i..] 와 hyp[j..] 의 LCS 길이
  const dp: number[][] = Array.from({ length: ref.length + 1 }, () =>
    new Array<number>(hyp.length + 1).fill(0),
  );
  for (let i = ref.length - 1; i >= 0; i--) {
    for (let j = hyp.length - 1; j >= 0; j--) {
      const row = dp[i] as number[];
      const next = dp[i + 1] as number[];
      row[j] =
        ref[i] === hyp[j]
          ? (next[j + 1] as number) + 1
          : Math.max(next[j] as number, row[j + 1] as number);
    }
  }

  const refMatched = new Array<boolean>(ref.length).fill(false);
  const hypMatched = new Array<boolean>(hyp.length).fill(false);
  let i = 0;
  let j = 0;
  while (i < ref.length && j < hyp.length) {
    if (ref[i] === hyp[j]) {
      refMatched[i] = true;
      hypMatched[j] = true;
      i++;
      j++;
    } else if ((dp[i + 1] as number[])[j]! >= (dp[i] as number[])[j + 1]!) {
      i++;
    } else {
      j++;
    }
  }

  const matchedCount = refMatched.filter(Boolean).length;
  return {
    score: matchedCount / Math.max(ref.length, hyp.length),
    reference: ref.map((word, index) => ({ word, matched: refMatched[index] === true })),
    extraWords: hyp.filter((_, index) => !hypMatched[index]),
    matchedCount,
  };
}
