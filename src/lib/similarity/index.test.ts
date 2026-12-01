import { describe, expect, it } from "vitest";
import { compareSentences, normalizeWords } from "./index";

describe("normalizeWords", () => {
  it("소문자로 바꾸고 구두점을 없앤다", () => {
    expect(normalizeWords("Hello, World!")).toEqual(["hello", "world"]);
  });

  it("줄임말의 작은따옴표는 남기고 곧은/굽은 따옴표를 같게 본다", () => {
    expect(normalizeWords("I’ve been here, don't go")).toEqual(["i've", "been", "here", "don't", "go"]);
  });

  it("빈 문자열은 빈 배열", () => {
    expect(normalizeWords("  ... ")).toEqual([]);
  });
});

describe("compareSentences", () => {
  it("완전히 같으면 1점", () => {
    const result = compareSentences("Nice to meet you.", "nice to meet you");
    expect(result.score).toBe(1);
    expect(result.reference.every((w) => w.matched)).toBe(true);
    expect(result.extraWords).toEqual([]);
  });

  it("일부만 맞으면 일치한 단어만 표시한다", () => {
    const result = compareSentences("Could you tell me the way", "could you tell the way");
    expect(result.matchedCount).toBe(5);
    expect(result.score).toBeCloseTo(5 / 6);
    expect(result.reference.find((w) => w.word === "me")?.matched).toBe(false);
  });

  it("전혀 다르면 0점", () => {
    const result = compareSentences("Nice to meet you", "banana apple");
    expect(result.score).toBe(0);
    expect(result.extraWords).toEqual(["banana", "apple"]);
  });

  it("말한 내용이 비어 있으면 0점", () => {
    const result = compareSentences("Nice to meet you", "");
    expect(result.score).toBe(0);
    expect(result.reference.every((w) => !w.matched)).toBe(true);
  });

  it("정답이 비어 있으면 0점", () => {
    expect(compareSentences("", "hello").score).toBe(0);
  });

  it("군더더기 단어가 있으면 점수가 내려간다", () => {
    const exact = compareSentences("I like coffee", "I like coffee");
    const extra = compareSentences("I like coffee", "I really like coffee a lot");
    expect(extra.score).toBeLessThan(exact.score);
    expect(extra.extraWords).toEqual(["really", "a", "lot"]);
  });

  it("순서가 뒤바뀌면 순서를 지킨 단어만 인정한다", () => {
    const result = compareSentences("one two three", "three two one");
    expect(result.matchedCount).toBe(1);
  });
});
