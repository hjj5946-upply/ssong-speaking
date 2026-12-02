// 학습·복습 세션: 서버 응답 해석, 제출 데이터, 결과 해석 (순수 함수).
// 단어 선정·보기 만들기·정답 판정은 서버(ssong_start_session / ssong_start_review / ssong_submit_answers)가 한다.
// 시작 응답에는 정답 표시가 없다. 화면은 고른 보기 번호만 보내고, 정답은 제출 응답으로 받는다(R-19).
import { parseEarnedXp, type EarnedXp } from "@/lib/gamification/gamification";
import {
  isLangId,
  isLevel,
  isPurposeId,
  type LangId,
  type Level,
  type PurposeId,
} from "@/lib/onboarding/options";

export type SessionKind = "new" | "review";

/** 새 단어 세션의 카드 (복습 세션에는 없다: 뜻을 먼저 보여 주지 않는다) */
export type StudyWord = {
  id: string;
  word: string;
  meaning: string;
  example: string;
  exampleTranslation: string;
  level: Level;
};

/** 퀴즈 유형 (서버가 단어마다 고른다: ssong_pick_quiz_type) */
export const QUIZ_TYPES = ["meaning_choice", "word_choice", "sentence_blank"] as const;
export type QuizType = (typeof QUIZ_TYPES)[number];

/** 예문 빈칸 자리 표시 (서버 ssong_blank_example 과 같은 문자열) */
export const BLANK_MARK = "____";

type QuestionBase = { wordId: string; choices: string[] };

/**
 * 서버가 만든 4지선다 문제. 정답 번호는 없다.
 * - meaning_choice: 영어 단어를 보고 뜻(한국어) 고르기
 * - word_choice: 뜻을 보고 영어 단어 고르기
 * - sentence_blank: 빈칸 예문(+번역)을 보고 영어 단어 고르기
 */
export type QuizQuestion =
  | (QuestionBase & { type: "meaning_choice"; word: string })
  | (QuestionBase & { type: "word_choice"; meaning: string })
  | (QuestionBase & { type: "sentence_blank"; sentence: string; sentenceTranslation: string });

export type StartedSession = {
  sessionId: string;
  kind: SessionKind;
  resumed: boolean;
  filledFromDaily: boolean;
  lang: LangId;
  level: Level;
  purpose: PurposeId;
  words: StudyWord[];
  questions: QuizQuestion[];
};

export type StartSessionResult =
  | { status: "ok"; session: StartedSession }
  | { status: "exhausted" | "no_content"; lang: LangId; level: Level; purpose: PurposeId }
  | { status: "empty" } // 복습: 지금 복습할 단어 없음
  | { status: "no_settings" | "not_registered" | "not_authenticated" };

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function parseWord(raw: unknown): StudyWord | null {
  if (!isRecord(raw)) return null;
  const { id, word, meaning, example, example_ko: exampleKo, level } = raw;
  if (!nonEmpty(id) || !nonEmpty(word) || !nonEmpty(meaning) || !isLevel(level)) return null;
  if (typeof example !== "string" || typeof exampleKo !== "string") return null;
  return { id, word, meaning, example, exampleTranslation: exampleKo, level };
}

// type 이 없으면(퀴즈 유형 추가 이전 서버·이전 세션) 뜻 고르기로 읽는다. 모르는 type 이면 null
function parseQuestion(raw: unknown): QuizQuestion | null {
  if (!isRecord(raw)) return null;
  const { word_id: wordId, choices } = raw;
  const type = raw.type ?? "meaning_choice";
  if (!nonEmpty(wordId) || !Array.isArray(choices) || choices.length === 0) return null;
  if (!choices.every(nonEmpty) || new Set(choices).size !== choices.length) return null;
  const base = { wordId, choices: choices as string[] };
  if (type === "meaning_choice") {
    return nonEmpty(raw.word) ? { ...base, type, word: raw.word } : null;
  }
  if (type === "word_choice") {
    return nonEmpty(raw.meaning) ? { ...base, type, meaning: raw.meaning } : null;
  }
  if (type === "sentence_blank") {
    const { sentence, sentence_ko: sentenceKo } = raw;
    if (!nonEmpty(sentence) || !sentence.includes(BLANK_MARK) || !nonEmpty(sentenceKo)) return null;
    return { ...base, type, sentence, sentenceTranslation: sentenceKo };
  }
  return null;
}

function allParsed<T>(items: (T | null)[]): items is T[] {
  return items.every((item) => item !== null);
}

// ssong_start_session / ssong_start_review 의 jsonb 응답 → 타입. 모르는 형식이면 null (화면은 오류 안내)
export function parseStartSession(raw: unknown): StartSessionResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "no_settings" || status === "not_registered" || status === "not_authenticated" || status === "empty") {
    return { status };
  }
  if (status === "exhausted" || status === "no_content") {
    if (!isLangId(raw.lang) || !isLevel(raw.level) || !isPurposeId(raw.purpose)) return null;
    return { status, lang: raw.lang, level: raw.level, purpose: raw.purpose };
  }
  if (status !== "ok") return null;
  const { kind } = raw;
  if (kind !== "new" && kind !== "review") return null;
  if (!nonEmpty(raw.session_id) || !isLangId(raw.lang) || !isLevel(raw.level) || !isPurposeId(raw.purpose)) {
    return null;
  }
  if (!Array.isArray(raw.words) || !Array.isArray(raw.questions)) return null;
  const words = raw.words.map(parseWord);
  const questions = raw.questions.map(parseQuestion);
  if (!allParsed(words) || !allParsed(questions) || questions.length === 0) return null;
  // 새 단어 세션: 카드와 문제가 같은 단어 집합이어야 한다
  if (kind === "new") {
    const ids = new Set(words.map((w) => w.id));
    if (words.length !== questions.length || !questions.every((q) => ids.has(q.wordId))) return null;
  }
  return {
    status: "ok",
    session: {
      sessionId: raw.session_id,
      kind,
      resumed: raw.resumed === true,
      filledFromDaily: raw.filled_from_daily === true,
      lang: raw.lang,
      level: raw.level,
      purpose: raw.purpose,
      words,
      questions,
    },
  };
}

/**
 * 새 단어 세션에서 바로 보여 줄 정오 표시용 정답 번호.
 * 카드에서 이미 단어·뜻을 보여 준 단어라 화면이 즉시 피드백할 수 있다(표시용, 기록은 서버 판정).
 * 뜻 고르기는 카드의 뜻, 단어 고르기·예문 빈칸은 카드의 단어와 같은 보기.
 * 복습 세션(카드 없음)이거나 찾지 못하면 null → 제출 후 서버 결과로 보여 준다.
 */
export function knownAnswerIndex(question: QuizQuestion, words: readonly StudyWord[]): number | null {
  const word = words.find((w) => w.id === question.wordId);
  if (!word) return null;
  const index = question.choices.indexOf(question.type === "meaning_choice" ? word.meaning : word.word);
  return index >= 0 ? index : null;
}

export type AnswerRecord = { wordId: string; choice: number };

export type AnswerPayload = { word_id: string; choice: number }[];

// 제출 데이터: 문제마다 정확히 한 번씩, 있는 보기 번호로 답했을 때만 만든다(서버도 같은 검사를 한다)
export function buildAnswerPayload(
  questions: readonly QuizQuestion[],
  records: readonly AnswerRecord[],
): AnswerPayload | null {
  if (records.length !== questions.length) return null;
  const byId = new Map(questions.map((q) => [q.wordId, q]));
  const seen = new Set<string>();
  for (const r of records) {
    const q = byId.get(r.wordId);
    if (!q || seen.has(r.wordId) || !isIndex(r.choice) || r.choice >= q.choices.length) return null;
    seen.add(r.wordId);
  }
  return records.map((r) => ({ word_id: r.wordId, choice: r.choice }));
}

/** 서버 판정 결과 한 문제 (문제 순서대로) */
export type AnswerResult = {
  wordId: string;
  word: string;
  meaning: string;
  choice: number | null;
  answer: number;
  correct: boolean;
  /** 지금 복습 상태: 상자 0~5, 다음 복습 시각 */
  box: number;
  dueAt: Date;
};

export type SubmittedSession = {
  kind: SessionKind;
  total: number;
  correct: number;
  results: AnswerResult[];
  /** 이번 세트로 얻은 XP (M3). 서버가 XP 필드를 보내지 않으면 null */
  xp: EarnedXp | null;
};

export type SubmitResult =
  | ({ status: "ok" | "already_submitted" } & SubmittedSession)
  | { status: "not_found" | "invalid_answers" | "expired" | "not_authenticated" };

function parseAnswerResult(raw: unknown): AnswerResult | null {
  if (!isRecord(raw)) return null;
  const { word_id: wordId, word, meaning, choice, answer, is_correct: correct, box, due_at: dueAt } = raw;
  if (!nonEmpty(wordId) || !nonEmpty(word) || !nonEmpty(meaning) || !isIndex(answer)) return null;
  if (typeof correct !== "boolean" || !(choice === null || isIndex(choice))) return null;
  if (!isIndex(box) || box > 5 || typeof dueAt !== "string") return null;
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return null;
  return { wordId, word, meaning, choice, answer, correct, box, dueAt: due };
}

export function parseSubmitResult(raw: unknown): SubmitResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "ok" || status === "already_submitted") {
    const { kind, total, correct } = raw;
    if (kind !== "new" && kind !== "review") return null;
    if (!isIndex(total) || !isIndex(correct) || !Array.isArray(raw.results)) return null;
    const results = raw.results.map(parseAnswerResult);
    if (!allParsed(results)) return null;
    return { status, kind, total, correct, results, xp: parseEarnedXp(raw) };
  }
  if (
    status === "not_found" ||
    status === "invalid_answers" ||
    status === "expired" ||
    status === "not_authenticated"
  ) {
    return { status };
  }
  return null;
}
