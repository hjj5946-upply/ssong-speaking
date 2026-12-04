// 콘텐츠 규칙 검사 (순수 함수). npm run validate:content 가 이 모듈을 쓴다.
// 시드 생성기(wordSeed.ts / sentenceSeed.ts)의 형식 검사보다 엄격한 "집필 규칙"을 본다:
// 글자 종류, 길이, 트랙, 전역 유일성, 레벨별 개수.
// scripts/validate-content.mjs 가 Node 의 타입 제거 실행으로 이 파일을 직접 불러오므로
// 경로 별칭(@/…)·다른 .ts 파일 import 와 enum 같은 실행 코드가 있는 TS 문법을 쓰지 않는다.

export const CONTENT_TRACKS = ["daily", "travel", "business", "exam"] as const;
export const CONTENT_LEVELS = [0, 1, 2, 3, 4, 5] as const;

/** 레벨마다 최소 단어 수 (레벨 전체를 쓰는 "단어 공부" 목적이 한 세트 30개를 여러 날 돌릴 수 있는 양) */
export const MIN_WORDS_PER_LEVEL = 100;
/** 레벨마다 최소 문장 수 (레벨 전체를 쓰는 트랙 세트 10개를 여러 날 돌릴 수 있는 양) */
export const MIN_SENTENCES_PER_LEVEL = 100;

/** 영어 예문·문장에 쓸 수 있는 글자: ASCII 알파벳·공백과 아래 구두점뿐.
 *  대시(- 와 유니코드 대시), 글머리 기호, 둥근 따옴표, 줄임표는 모두 막힌다. */
const ENGLISH_ALLOWED = /^[A-Za-z ,.?!;']+$/;
/** 한글 뜻: 한글과 공백만 */
const MEANING_ALLOWED = /^[가-힣 ]+$/;
/** 문장 번역: 한글·공백과 마침표·쉼표·물음표·느낌표. 숫자는 쓰지 않는다. */
const TRANSLATION_ALLOWED = /^[가-힣 ,.?!]+$/;
/** 예문 번역: 문장 번역과 같지만 숫자를 허용한다("일주일은 7일이에요." 처럼 수를 그대로 쓴 예문이 있다) */
const EXAMPLE_TRANSLATION_ALLOWED = /^[가-힣0-9 ,.?!]+$/;
const ENDS_WITH_PUNCT = /[.?!]$/;
/** 축약형: 아포스트로피가 들어간 낱말 (I'm, don't, o'clock …) */
const CONTRACTION = /[A-Za-z]'[A-Za-z]/;

/** 문장에서 고유명사로 보지 않는 대문자 낱말.
 *  기존 콘텐츠가 이미 쓰고 있는 것만 담는다 → 새 고유명사가 들어오면 검사가 잡는다. */
const SENTENCE_CAPITAL_ALLOWED = new Set(["I", "English", "Sunday", "Friday"]);

/** 레벨별 문장·예문 낱말 수 범위. 레벨이 올라갈수록 길어진다(기존 콘텐츠 분포에 맞춘 띠).
 *  Lv5 문장은 8~18 낱말로 쓰는 것이 기준이고, 여기서는 기존 7낱말 문장까지 함께 통과시킨다. */
const SENTENCE_WORDS: Record<number, [number, number]> = {
  0: [2, 8],
  1: [3, 10],
  2: [4, 12],
  3: [5, 14],
  4: [6, 16],
  5: [7, 18],
};
const EXAMPLE_WORDS: [number, number] = [2, 12];

export type ContentWord = {
  key: string;
  word: string;
  meaning: string;
  example: string;
  exampleTranslation: string;
  tracks: string[];
};

export type ContentSentence = {
  key: string;
  sentence: string;
  translation: string;
  tracks: string[];
};

export type WordFile = { path: string; lang: string; level: number; words: ContentWord[] };
export type SentenceFile = { path: string; lang: string; level: number; sentences: ContentSentence[] };

export type ContentInput = { path: string; data: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** 파일 경로(…/{lang}/{level}.json) */
function fromPath(path: string): { lang: string; level: number } | null {
  const match = /([a-z]{2})[\\/](\d)\.json$/.exec(path);
  return match ? { lang: match[1] as string, level: Number(match[2]) } : null;
}

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 규칙적인 변화로 만들 수 없는 꼴. 쓰는 예문이 생길 때마다 더한다. */
const IRREGULAR_FORMS: Record<string, readonly string[]> = {
  overcome: ["overcame"],
};

/** 예문에 단어가 들어갔는지. 규칙적인 어미 변화(plays, started, groceries …)는 같은 단어로 본다.
 *  새 단어는 예문에 원형을 그대로 쓰는 것이 기준이고, 이 느슨한 검사는 기존 예문을 위한 것이다. */
export function exampleHasWord(example: string, word: string): boolean {
  const stems = new Set<string>([word, ...(IRREGULAR_FORMS[word] ?? [])]);
  if (/y$/.test(word)) stems.add(word.replace(/y$/, "ie"));
  if (/e$/.test(word)) stems.add(word.replace(/e$/, ""));
  for (const stem of stems) {
    if (new RegExp(`\\b${escapeRegExp(stem)}(?:s|es|ed|d|ing|r|st)?\\b`, "i").test(example)) return true;
  }
  return false;
}

/** 문장 안의 고유명사 후보: 첫 낱말이 아닌데 대문자로 시작하는 낱말 */
export function properNouns(sentence: string): string[] {
  const words = sentence.split(/\s+/).filter(Boolean);
  return words
    .slice(1)
    .map((w) => w.replace(/[^A-Za-z']/g, ""))
    .filter((w) => /^[A-Z]/.test(w) && !SENTENCE_CAPITAL_ALLOWED.has(w));
}

/** 트랙 값 검사: 모르는 값·중복 없음 + daily 포함 */
function trackErrors(tracks: unknown, at: string): string[] {
  if (!Array.isArray(tracks)) return [`${at}.tracks 배열이 없어요`];
  const errors: string[] = [];
  const bad = tracks.filter((t) => !(CONTENT_TRACKS as readonly string[]).includes(String(t)));
  if (bad.length > 0) errors.push(`${at}.tracks 에 모르는 값: ${bad.join(", ")}`);
  if (new Set(tracks).size !== tracks.length) errors.push(`${at}.tracks 에 중복이 있어요`);
  if (!tracks.includes("daily")) errors.push(`${at}.tracks 에 daily 가 없어요`);
  return errors;
}

/** 같은 값이 두 번 나오면 오류. 어디서 먼저 나왔는지 함께 알려 준다. */
function uniqueChecker() {
  const seen = new Map<string, string>();
  return (field: string, value: string, at: string): string[] => {
    const id = `${field}:${value}`;
    const first = seen.get(id);
    if (first !== undefined) return [`${at}.${field}(${value}) 가 ${first} 와 중복이에요`];
    seen.set(id, at);
    return [];
  };
}

function englishErrors(text: string, at: string, field: string, range: [number, number]): string[] {
  const errors: string[] = [];
  if (!ENGLISH_ALLOWED.test(text)) {
    errors.push(`${at}.${field} 에 쓸 수 없는 글자가 있어요 (ASCII 알파벳·공백·,.?!;' 만)`);
  }
  if (!ENDS_WITH_PUNCT.test(text)) errors.push(`${at}.${field} 은 . ? ! 로 끝나야 해요`);
  const n = wordCount(text);
  if (n < range[0] || n > range[1]) {
    errors.push(`${at}.${field} 은 ${range[0]}~${range[1]} 낱말이어야 해요 (현재 ${n})`);
  }
  return errors;
}

/** 단어 파일 검사. 돌려주는 배열이 비어 있으면 통과. */
export function validateWordContent(inputs: readonly ContentInput[]): string[] {
  const errors: string[] = [];
  const unique = uniqueChecker();
  const perLevel = new Map<number, number>();

  for (const { path, data } of inputs) {
    const expected = fromPath(path);
    if (!expected) {
      errors.push(`${path}: 경로는 content/words/{lang}/{level}.json 이어야 해요`);
      continue;
    }
    if (!isRecord(data)) {
      errors.push(`${path}: 객체가 아니에요`);
      continue;
    }
    if (data.lang !== expected.lang || data.level !== expected.level) {
      errors.push(`${path}: 파일 위치와 내용(lang/level)이 달라요`);
    }
    if (!Array.isArray(data.words) || data.words.length === 0) {
      errors.push(`${path}: words 배열이 비었어요`);
      continue;
    }
    perLevel.set(expected.level, (perLevel.get(expected.level) ?? 0) + data.words.length);

    data.words.forEach((item: unknown, index: number) => {
      const at = `${path} words[${index}]`;
      if (!isRecord(item)) {
        errors.push(`${at}: 객체가 아니에요`);
        return;
      }
      const { key, word, meaning, example, exampleTranslation } = item;
      for (const [field, value] of Object.entries({ key, word, meaning, example, exampleTranslation })) {
        if (!nonEmpty(value)) errors.push(`${at}.${field} 가 비었어요`);
      }
      if (!nonEmpty(key) || !nonEmpty(word) || !nonEmpty(meaning) || !nonEmpty(example) || !nonEmpty(exampleTranslation)) {
        errors.push(...trackErrors(item.tracks, at));
        return;
      }

      if (!/^[a-z][a-z ]*$/.test(word)) errors.push(`${at}.word 는 영문 소문자와 공백만 써요`);
      const wantKey = `${expected.lang}-${expected.level}-${word.replace(/ /g, "-")}`;
      if (key !== wantKey) errors.push(`${at}.key 는 ${wantKey} 여야 해요 (현재 ${key})`);

      if (!MEANING_ALLOWED.test(meaning)) errors.push(`${at}.meaning 은 한글과 공백만 써요`);
      errors.push(...englishErrors(example, at, "example", EXAMPLE_WORDS));
      if (!exampleHasWord(example, word)) errors.push(`${at}.example 에 ${word} 가 없어요`);
      if (!EXAMPLE_TRANSLATION_ALLOWED.test(exampleTranslation)) {
        errors.push(`${at}.exampleTranslation 은 한글·숫자·공백과 . , ? ! 만 써요`);
      }
      if (!ENDS_WITH_PUNCT.test(exampleTranslation)) errors.push(`${at}.exampleTranslation 은 . ? ! 로 끝나야 해요`);

      errors.push(...unique("key", key, at));
      errors.push(...unique("word", word, at));
      errors.push(...unique("meaning", meaning, at));
      errors.push(...trackErrors(item.tracks, at));
    });
  }

  for (const level of CONTENT_LEVELS) {
    const n = perLevel.get(level) ?? 0;
    if (n < MIN_WORDS_PER_LEVEL) errors.push(`레벨 ${level}: 단어가 ${n}개예요 (${MIN_WORDS_PER_LEVEL}개 이상)`);
  }
  return errors;
}

/** 문장 파일 검사. 돌려주는 배열이 비어 있으면 통과. */
export function validateSentenceContent(inputs: readonly ContentInput[]): string[] {
  const errors: string[] = [];
  const unique = uniqueChecker();
  const perLevel = new Map<number, string[]>();

  for (const { path, data } of inputs) {
    const expected = fromPath(path);
    if (!expected) {
      errors.push(`${path}: 경로는 content/sentences/{lang}/{level}.json 이어야 해요`);
      continue;
    }
    if (!isRecord(data)) {
      errors.push(`${path}: 객체가 아니에요`);
      continue;
    }
    if (data.lang !== expected.lang || data.level !== expected.level) {
      errors.push(`${path}: 파일 위치와 내용(lang/level)이 달라요`);
    }
    if (!Array.isArray(data.sentences) || data.sentences.length === 0) {
      errors.push(`${path}: sentences 배열이 비었어요`);
      continue;
    }
    const keys = perLevel.get(expected.level) ?? [];
    perLevel.set(expected.level, keys);
    const range = SENTENCE_WORDS[expected.level] ?? [2, 18];

    data.sentences.forEach((item: unknown, index: number) => {
      const at = `${path} sentences[${index}]`;
      if (!isRecord(item)) {
        errors.push(`${at}: 객체가 아니에요`);
        return;
      }
      const { key, sentence, translation } = item;
      for (const [field, value] of Object.entries({ key, sentence, translation })) {
        if (!nonEmpty(value)) errors.push(`${at}.${field} 가 비었어요`);
      }
      if (!nonEmpty(key) || !nonEmpty(sentence) || !nonEmpty(translation)) {
        errors.push(...trackErrors(item.tracks, at));
        return;
      }
      keys.push(key);

      if (!new RegExp(`^sen-${expected.lang}-${expected.level}-(?:\\d\\d|[1-9]\\d\\d)$`).test(key)) {
        errors.push(`${at}.key 는 sen-${expected.lang}-${expected.level}-01 모양이어야 해요 (현재 ${key})`);
      }
      errors.push(...englishErrors(sentence, at, "sentence", range));
      if (CONTRACTION.test(sentence)) errors.push(`${at}.sentence 에 축약형을 쓰지 않아요`);
      const nouns = properNouns(sentence);
      if (nouns.length > 0) errors.push(`${at}.sentence 에 고유명사로 보이는 낱말: ${nouns.join(", ")}`);

      if (!TRANSLATION_ALLOWED.test(translation)) {
        errors.push(`${at}.translation 은 한글·공백과 . , ? ! 만 써요`);
      }
      if (!ENDS_WITH_PUNCT.test(translation)) errors.push(`${at}.translation 은 . ? ! 로 끝나야 해요`);

      errors.push(...unique("key", key, at));
      errors.push(...unique("sentence", sentence, at));
      errors.push(...unique("translation", translation, at));
      errors.push(...trackErrors(item.tracks, at));
    });
  }

  for (const level of CONTENT_LEVELS) {
    const keys = perLevel.get(level) ?? [];
    if (keys.length < MIN_SENTENCES_PER_LEVEL) {
      errors.push(`레벨 ${level}: 문장이 ${keys.length}개예요 (${MIN_SENTENCES_PER_LEVEL}개 이상)`);
      continue;
    }
    // key 의 번호가 01 부터 빠짐없이 이어지는지 (중간에 비면 사람이 번호를 잘못 붙인 것)
    const numbers = keys.map((k) => Number(k.slice(k.lastIndexOf("-") + 1))).sort((a, b) => a - b);
    const gaps = numbers.filter((n, i) => n !== i + 1);
    if (gaps.length > 0) errors.push(`레벨 ${level}: 문장 번호가 01 부터 이어지지 않아요 (${keys.length}개)`);
  }
  return errors;
}

export function validateContent(
  words: readonly ContentInput[],
  sentences: readonly ContentInput[],
): string[] {
  return [...validateWordContent(words), ...validateSentenceContent(sentences)];
}
