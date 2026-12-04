import { describe, expect, it } from "vitest";
import {
  MIN_SENTENCES_PER_LEVEL,
  exampleHasWord,
  properNouns,
  validateSentenceContent,
  validateWordContent,
  type ContentSentence,
  type ContentWord,
} from "./validate";

// 레벨마다 최소 개수가 있으므로, 한 항목만 보는 검사는 "그 항목에 대한 오류"만 골라 본다.
const WORD_PATH = "content/words/en/3.json";
const SENT_PATH = "content/sentences/en/3.json";

const word = (overrides: Partial<ContentWord> = {}): ContentWord => ({
  key: "en-3-itinerary",
  word: "itinerary",
  meaning: "여행 일정표",
  example: "She printed the itinerary before the trip.",
  exampleTranslation: "그녀는 여행 전에 일정표를 출력했어요.",
  tracks: ["daily", "travel"],
  ...overrides,
});

const sentence = (overrides: Partial<ContentSentence> = {}): ContentSentence => ({
  key: "sen-en-3-01",
  sentence: "We checked the itinerary once more before leaving the hotel.",
  translation: "우리는 호텔을 떠나기 전에 일정표를 한 번 더 확인했어요.",
  tracks: ["daily", "travel"],
  ...overrides,
});

const wordErrors = (overrides: Partial<ContentWord> = {}) =>
  validateWordContent([{ path: WORD_PATH, data: { lang: "en", level: 3, words: [word(overrides)] } }]).filter((e) =>
    e.startsWith(WORD_PATH),
  );

const sentenceErrors = (overrides: Partial<ContentSentence> = {}) =>
  validateSentenceContent([
    { path: SENT_PATH, data: { lang: "en", level: 3, sentences: [sentence(overrides)] } },
  ]).filter((e) => e.startsWith(SENT_PATH));

describe("단어 규칙", () => {
  it("규칙을 지킨 단어는 오류가 없다", () => {
    expect(wordErrors()).toEqual([]);
  });

  it("key 는 en-{레벨}-{단어}", () => {
    expect(wordErrors({ key: "en-3-trip" })).toHaveLength(1);
    expect(wordErrors({ key: "itinerary" })).toHaveLength(1);
  });

  it("뜻은 한글과 공백만 (영문·숫자·구두점 금지)", () => {
    expect(wordErrors({ meaning: "여행 일정표(itinerary)" })).toHaveLength(1);
    expect(wordErrors({ meaning: "일정표 2개" })).toHaveLength(1);
  });

  it("예문은 ASCII 구두점만 (대시·글머리 기호·둥근 따옴표 금지)", () => {
    expect(wordErrors({ example: "She printed the itinerary - twice." })).toHaveLength(1);
    expect(wordErrors({ example: "She printed the itinerary — twice." })).toHaveLength(1);
    expect(wordErrors({ example: "• She printed the itinerary." })).toHaveLength(1);
    expect(wordErrors({ example: "She printed the “itinerary”." })).toHaveLength(1);
  });

  it("예문은 . ? ! 로 끝나고 2~12 낱말", () => {
    expect(wordErrors({ example: "She printed the itinerary" })).toHaveLength(1);
    expect(wordErrors({ example: "itinerary." })).toHaveLength(1);
    expect(
      wordErrors({ example: "She printed the itinerary before the trip and then she called her friend again." }),
    ).toHaveLength(1);
  });

  it("예문에 단어가 들어가야 한다 (규칙적인 어미 변화는 통과)", () => {
    expect(wordErrors({ example: "She printed the plan before the trip." })).toHaveLength(1);
    expect(wordErrors({ example: "She lost two itineraries last year." })).toEqual([]);
  });

  it("예문 번역은 한글·숫자·공백과 . , ? ! 만", () => {
    expect(wordErrors({ exampleTranslation: "그녀는 itinerary 를 출력했어요." })).toHaveLength(1);
    expect(wordErrors({ exampleTranslation: "그녀는 일정표를 출력했어요" })).toHaveLength(1);
    expect(wordErrors({ exampleTranslation: "일주일은 7일이에요." })).toEqual([]);
  });

  it("트랙: daily 필수, 모르는 값·중복 금지", () => {
    expect(wordErrors({ tracks: ["travel"] })).toHaveLength(1);
    expect(wordErrors({ tracks: ["daily", "vacation"] })).toHaveLength(1);
    expect(wordErrors({ tracks: ["daily", "daily"] })).toHaveLength(1);
  });

  it("key·단어·뜻은 파일을 넘어 전역 유일", () => {
    const dupe = (overrides: Partial<ContentWord>) =>
      validateWordContent([
        { path: WORD_PATH, data: { lang: "en", level: 3, words: [word()] } },
        { path: "content/words/en/4.json", data: { lang: "en", level: 4, words: [word({ key: "en-4-itinerary", ...overrides })] } },
      ]).filter((e) => e.includes("중복"));
    expect(dupe({})).toHaveLength(2); // 단어·뜻 중복
    expect(dupe({ word: "layover", key: "en-4-layover", meaning: "경유 대기" })).toEqual([]);
    expect(dupe({ word: "layover", key: "en-4-layover" })).toHaveLength(1); // 뜻만 중복
  });

  it("레벨별 최소 개수를 못 채우면 레벨마다 오류", () => {
    const errors = validateWordContent([{ path: WORD_PATH, data: { lang: "en", level: 3, words: [word()] } }]);
    expect(errors.filter((e) => e.startsWith("레벨"))).toHaveLength(6);
  });
});

describe("문장 규칙", () => {
  it("규칙을 지킨 문장은 오류가 없다", () => {
    expect(sentenceErrors()).toEqual([]);
  });

  it("key 는 sen-en-{레벨}-{두~세 자리}", () => {
    expect(sentenceErrors({ key: "sen-en-3-1" })).toHaveLength(1);
    expect(sentenceErrors({ key: "sen-en-4-01" })).toHaveLength(1);
    // 레벨당 100개이므로 세 자리(100)까지 쓴다. 0 으로 시작하는 세 자리·네 자리는 아니다.
    expect(sentenceErrors({ key: "sen-en-3-100" })).toEqual([]);
    expect(sentenceErrors({ key: "sen-en-3-010" })).toHaveLength(1);
    expect(sentenceErrors({ key: "sen-en-3-1000" })).toHaveLength(1);
  });

  it("숫자·축약형·고유명사 금지", () => {
    expect(sentenceErrors({ sentence: "We checked the itinerary at 7 before leaving." })).not.toEqual([]);
    expect(sentenceErrors({ sentence: "We did not check the itinerary before leaving the hotel." })).toEqual([]);
    expect(
      sentenceErrors({ sentence: "We didn't check the itinerary once more before leaving the hotel." }),
    ).toHaveLength(1);
    expect(
      sentenceErrors({ sentence: "We checked the itinerary once more before leaving Seoul today." }),
    ).toHaveLength(1);
    // 기존 콘텐츠가 쓰는 대문자 낱말은 허용 목록에 있다
    expect(sentenceErrors({ sentence: "We practice English before leaving the hotel every single morning." })).toEqual(
      [],
    );
  });

  it("낱말 수는 레벨 범위 안 (Lv3 는 5~14)", () => {
    expect(sentenceErrors({ sentence: "We checked it." })).toHaveLength(1);
    expect(
      sentenceErrors({
        sentence: "We checked the itinerary once more before leaving the hotel and then we walked to the station.",
      }),
    ).toHaveLength(1);
  });

  it("Lv5 는 18 낱말까지 (여행 문장 기준 8~18)", () => {
    const long = "We checked the itinerary once more before leaving the hotel and then walked slowly to the old station.";
    expect(long.split(" ")).toHaveLength(18);
    const errors = validateSentenceContent([
      { path: "content/sentences/en/5.json", data: { lang: "en", level: 5, sentences: [sentence({ key: "sen-en-5-01", sentence: long })] } },
    ]).filter((e) => e.includes("sentences[0]"));
    expect(errors).toEqual([]);
  });

  it("번역은 한글·공백과 . , ? ! 만 (숫자 금지)", () => {
    expect(sentenceErrors({ translation: "우리는 7시에 일정표를 확인했어요." })).toHaveLength(1);
    expect(sentenceErrors({ translation: "우리는 itinerary 를 확인했어요." })).toHaveLength(1);
    expect(sentenceErrors({ translation: "우리는 일정표를 확인했어요" })).toHaveLength(1);
    expect(sentenceErrors({ translation: "우리는 일정표를 확인했어요, 그리고 떠났어요!" })).toEqual([]);
  });

  it("문장·번역은 전역 유일", () => {
    const errors = validateSentenceContent([
      { path: SENT_PATH, data: { lang: "en", level: 3, sentences: [sentence()] } },
      {
        path: "content/sentences/en/4.json",
        data: { lang: "en", level: 4, sentences: [sentence({ key: "sen-en-4-01" })] },
      },
    ]).filter((e) => e.includes("중복"));
    expect(errors).toHaveLength(2);
  });

  it("번호가 01 부터 이어지지 않으면 오류", () => {
    const num = (n: number) => (n < 100 ? String(n).padStart(2, "0") : String(n));
    const list = Array.from({ length: MIN_SENTENCES_PER_LEVEL }, (_, i) => sentence({ key: `sen-en-3-${num(i + 1)}` }));
    const unique = list.map((s, i) => ({ ...s, sentence: `We checked plan number ${"a".repeat(i + 1)} before leaving.`, translation: `번역 ${"가".repeat(i + 1)} 이에요.` }));
    const ok = validateSentenceContent([{ path: SENT_PATH, data: { lang: "en", level: 3, sentences: unique } }]);
    expect(ok.filter((e) => e.startsWith("레벨 3"))).toEqual([]);
    const gap = unique.map((s, i) => (i === 5 ? { ...s, key: `sen-en-3-${num(MIN_SENTENCES_PER_LEVEL + 1)}` } : s));
    const bad = validateSentenceContent([{ path: SENT_PATH, data: { lang: "en", level: 3, sentences: gap } }]);
    expect(bad.filter((e) => e.startsWith("레벨 3"))).toHaveLength(1);
  });
});

describe("도움 함수", () => {
  it("exampleHasWord: 원형·복수·과거·진행·비교급, 불규칙(overcome)", () => {
    expect(exampleHasWord("The bus stops here.", "stop")).toBe(true);
    expect(exampleHasWord("I buy groceries every week.", "grocery")).toBe(true);
    expect(exampleHasWord("The farm supplies fresh eggs.", "supply")).toBe(true);
    expect(exampleHasWord("She overcame her fear.", "overcome")).toBe(true);
    expect(exampleHasWord("Passengers disembark here.", "disembark")).toBe(true);
    expect(exampleHasWord("The plan was good.", "planning")).toBe(false);
    expect(exampleHasWord("He is a planner.", "plan")).toBe(false);
  });

  it("properNouns: 첫 낱말은 보지 않고, 허용 목록은 걸러낸다", () => {
    expect(properNouns("Seoul is far from here.")).toEqual([]);
    expect(properNouns("I live in Seoul now.")).toEqual(["Seoul"]);
    expect(properNouns("I speak a little English.")).toEqual([]);
    expect(properNouns("We meet on Friday and Sunday.")).toEqual([]);
  });
});
