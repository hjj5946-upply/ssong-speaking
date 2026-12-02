import { describe, expect, it } from "vitest";
import vectors from "./scoreVectors.json";
import { isSpeakingPass, normalizeSpeech, SPEAKING_PASS_SCORE, speakingScore } from "./score";

describe("정규화 normalizeSpeech", () => {
  it("소문자, 구두점 → 공백, 아포스트로피 삭제", () => {
    expect(normalizeSpeech("Hello, World! It's me.")).toEqual(["hello", "world", "its", "me"]);
    expect(normalizeSpeech("Don’t   stop‘s `x´ ʼy")).toEqual(["dont", "stops", "x", "y"]);
    expect(normalizeSpeech("well-known")).toEqual(["well", "known"]);
  });

  it("0~20 숫자만 영어 단어로", () => {
    expect(normalizeSpeech("0 1 9 10 13 20 21 100 05 3pm")).toEqual([
      "zero",
      "one",
      "nine",
      "ten",
      "thirteen",
      "twenty",
      "21",
      "100",
      "five",
      "3pm",
    ]);
  });

  it("빈 입력", () => {
    expect(normalizeSpeech("")).toEqual([]);
    expect(normalizeSpeech("  ?! … ")).toEqual([]);
  });
});

describe("채점 speakingScore", () => {
  it("통과 점수는 70", () => {
    expect(SPEAKING_PASS_SCORE).toBe(70);
    expect(isSpeakingPass(70)).toBe(true);
    expect(isSpeakingPass(69)).toBe(false);
  });

  // 서버(ssong_speaking_score)와 같은 벡터: supabase/tests/speaking.db.test.ts
  it.each(vectors.cases)("공용 벡터: $note", ({ target, spoken, score, passed }) => {
    const got = speakingScore(target, spoken);
    expect(got).toBe(score);
    expect(isSpeakingPass(got)).toBe(passed);
  });

  it("벡터 개수 확인(빈 파일 방지)", () => {
    expect(vectors.cases.length).toBeGreaterThanOrEqual(20);
  });
});
