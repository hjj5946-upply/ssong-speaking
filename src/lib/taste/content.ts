// 맛보기 1세트 콘텐츠: 형식 검사, 파일 고르기(폴백), 퀴즈 만들기 (순수 함수).
// 콘텐츠 파일 경로 규칙: content/taste/{lang}/{purpose}/{level}.json
import { isLangId, isLevel, isPurposeId, type LangId, type Level, type PurposeId } from "@/lib/onboarding/options";
import { shuffle, type Rng } from "@/lib/random";

export type TasteWord = {
  id: string;
  word: string;
  /** 한국어 뜻 1개 */
  meaning: string;
  /** 영어 예문 1개 */
  example: string;
  /** 예문 한국어 번역 */
  exampleTranslation: string;
};

export type TasteSet = {
  /** 개발·검증용 임시 데이터이면 true */
  dev?: boolean;
  lang: LangId;
  purpose: PurposeId;
  level: Level;
  words: TasteWord[];
};

export const TASTE_WORD_COUNT = 5;
export const TASTE_CHOICE_COUNT = 4;
export const FALLBACK_PURPOSE: PurposeId = "daily";

export type TasteKey = `${LangId}/${PurposeId}/${Level}`;

export function tasteKey(lang: LangId, purpose: PurposeId, level: Level): TasteKey {
  return `${lang}/${purpose}/${level}`;
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

// expectedKey: 파일 경로에서 나온 키. 파일 안의 lang/purpose/level 과 같아야 한다.
export function validateTasteSet(raw: unknown, expectedKey?: string): string[] {
  const errors: string[] = [];
  if (typeof raw !== "object" || raw === null) return ["객체가 아니에요"];
  const set = raw as Record<string, unknown>;
  if (!isLangId(set.lang)) errors.push("lang 값이 올바르지 않아요");
  if (!isPurposeId(set.purpose)) errors.push("purpose 값이 올바르지 않아요");
  if (!isLevel(set.level)) errors.push("level 은 0~5 정수여야 해요");
  if (set.dev !== undefined && typeof set.dev !== "boolean") errors.push("dev 는 true/false 여야 해요");
  if (expectedKey && errors.length === 0) {
    const key = `${String(set.lang)}/${String(set.purpose)}/${String(set.level)}`;
    if (key !== expectedKey) errors.push(`파일 위치(${expectedKey})와 내용(${key})이 달라요`);
  }
  if (!Array.isArray(set.words)) return [...errors, "words 배열이 없어요"];
  if (set.words.length !== TASTE_WORD_COUNT) {
    errors.push(`words 는 ${TASTE_WORD_COUNT}개여야 해요 (지금 ${set.words.length}개)`);
  }

  const ids = new Set<string>();
  const meanings = new Set<string>();
  set.words.forEach((item: unknown, index) => {
    const w = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const where = `words[${index}]`;
    if (!nonEmptyString(w.id)) errors.push(`${where}.id 가 비었어요`);
    else if (ids.has(w.id)) errors.push(`${where}.id(${w.id}) 가 중복이에요`);
    else ids.add(w.id);
    for (const field of ["word", "meaning", "example", "exampleTranslation"] as const) {
      if (!nonEmptyString(w[field])) errors.push(`${where}.${field} 가 비었어요`);
    }
    // 뜻이 겹치면 4지선다에서 정답이 둘이 된다
    if (nonEmptyString(w.meaning)) {
      if (meanings.has(w.meaning)) errors.push(`${where}.meaning(${w.meaning}) 이 다른 단어와 같아요`);
      meanings.add(w.meaning);
    }
  });
  return errors;
}

export type ResolvedTaste = { key: TasteKey; fallback: boolean };

// 고른 (목적, 레벨) 파일이 없으면 → 같은 레벨 daily → 가장 가까운 낮은 레벨 daily. 모두 없으면 null.
export function resolveTasteKey(
  available: ReadonlySet<string>,
  lang: LangId,
  purpose: PurposeId,
  level: Level,
): ResolvedTaste | null {
  const exact = tasteKey(lang, purpose, level);
  if (available.has(exact)) return { key: exact, fallback: false };
  for (let lower = level; lower >= 0; lower -= 1) {
    const key = tasteKey(lang, FALLBACK_PURPOSE, lower as Level);
    if (available.has(key)) return { key, fallback: true };
  }
  return null;
}

export type TasteQuizQuestion = { wordId: string; word: string; answer: string; choices: string[] };

// 단어마다 한 문제. 보기는 같은 세트의 다른 단어 뜻에서 뽑는다.
export function buildTasteQuiz(words: readonly TasteWord[], rng: Rng): TasteQuizQuestion[] {
  return shuffle(words, rng).map((word) => {
    const others = shuffle(
      words.filter((other) => other.id !== word.id && other.meaning !== word.meaning),
      rng,
    )
      .slice(0, TASTE_CHOICE_COUNT - 1)
      .map((other) => other.meaning);
    return {
      wordId: word.id,
      word: word.word,
      answer: word.meaning,
      choices: shuffle([word.meaning, ...others], rng),
    };
  });
}
