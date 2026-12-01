// 오늘의 학습 세션: 서버 응답 해석, 퀴즈 만들기, 정오답 집계·제출 데이터 (순수 함수).
// 단어 선정은 서버(ssong_start_session)가 한다. 여기서는 받은 단어로 화면용 퀴즈만 만든다.
import {
  isLangId,
  isLevel,
  isPurposeId,
  type LangId,
  type Level,
  type PurposeId,
} from "@/lib/onboarding/options";
import { shuffle, type Rng } from "@/lib/random";
import { QUIZ_CHOICES } from "./config";

export type StudyWord = {
  id: string;
  word: string;
  meaning: string;
  example: string;
  exampleTranslation: string;
  level: Level;
};

export type DistractorCandidate = { meaning: string; level: Level };

export type StartedSession = {
  sessionId: string;
  resumed: boolean;
  filledFromDaily: boolean;
  lang: LangId;
  level: Level;
  purpose: PurposeId;
  words: StudyWord[];
  distractors: DistractorCandidate[];
};

export type StartSessionResult =
  | { status: "ok"; session: StartedSession }
  | { status: "exhausted" | "no_content"; lang: LangId; level: Level; purpose: PurposeId }
  | { status: "no_settings" | "not_registered" | "not_authenticated" };

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function parseWord(raw: unknown): StudyWord | null {
  if (!isRecord(raw)) return null;
  const { id, word, meaning, example, example_ko: exampleKo, level } = raw;
  if (!nonEmpty(id) || !nonEmpty(word) || !nonEmpty(meaning) || !isLevel(level)) return null;
  if (typeof example !== "string" || typeof exampleKo !== "string") return null;
  return { id, word, meaning, example, exampleTranslation: exampleKo, level };
}

// ssong_start_session 의 jsonb 응답 → 타입. 모르는 형식이면 null (화면은 오류 안내)
export function parseStartSession(raw: unknown): StartSessionResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "no_settings" || status === "not_registered" || status === "not_authenticated") {
    return { status };
  }
  if (status === "exhausted" || status === "no_content") {
    if (!isLangId(raw.lang) || !isLevel(raw.level) || !isPurposeId(raw.purpose)) return null;
    return { status, lang: raw.lang, level: raw.level, purpose: raw.purpose };
  }
  if (status !== "ok") return null;
  if (!nonEmpty(raw.session_id) || !isLangId(raw.lang) || !isLevel(raw.level) || !isPurposeId(raw.purpose)) {
    return null;
  }
  if (!Array.isArray(raw.words) || !Array.isArray(raw.distractors)) return null;
  const words = raw.words.map(parseWord);
  if (words.length === 0 || words.some((w) => w === null)) return null;
  const distractors = raw.distractors.flatMap((d): DistractorCandidate[] =>
    isRecord(d) && nonEmpty(d.meaning) && isLevel(d.level) ? [{ meaning: d.meaning, level: d.level }] : [],
  );
  return {
    status: "ok",
    session: {
      sessionId: raw.session_id,
      resumed: raw.resumed === true,
      filledFromDaily: raw.filled_from_daily === true,
      lang: raw.lang,
      level: raw.level,
      purpose: raw.purpose,
      words: words as StudyWord[],
      distractors,
    },
  };
}

export type StudyQuizQuestion = { wordId: string; word: string; answer: string; choices: string[] };

// 단어마다 뜻 고르기 한 문제. 오답 보기는 같은 레벨에서 먼저, 모자라면 레벨이 가까운 순서로.
// 후보 = 세션의 다른 단어 뜻 + 서버가 준 오답 후보. 같은 뜻은 한 번만, 정답과 같은 뜻은 제외.
export function buildStudyQuiz(
  words: readonly StudyWord[],
  distractors: readonly DistractorCandidate[],
  rng: Rng,
  choiceCount: number = QUIZ_CHOICES,
): StudyQuizQuestion[] {
  return shuffle(words, rng).map((word) => {
    const candidates: DistractorCandidate[] = [
      ...words.filter((w) => w.id !== word.id).map((w) => ({ meaning: w.meaning, level: w.level })),
      ...distractors,
    ];
    const byDistance = new Map<number, DistractorCandidate[]>();
    for (const c of candidates) {
      const d = Math.abs(c.level - word.level);
      byDistance.set(d, [...(byDistance.get(d) ?? []), c]);
    }
    const picked = new Set<string>([word.meaning]);
    const wrong: string[] = [];
    for (const distance of [...byDistance.keys()].sort((a, b) => a - b)) {
      for (const c of shuffle(byDistance.get(distance) ?? [], rng)) {
        if (wrong.length >= choiceCount - 1) break;
        if (picked.has(c.meaning)) continue;
        picked.add(c.meaning);
        wrong.push(c.meaning);
      }
    }
    return { wordId: word.id, word: word.word, answer: word.meaning, choices: shuffle([word.meaning, ...wrong], rng) };
  });
}

export type AnswerRecord = { wordId: string; correct: boolean };

export type SessionSummary = { total: number; correct: number; wrongWordIds: string[] };

export function summarize(records: readonly AnswerRecord[]): SessionSummary {
  return {
    total: records.length,
    correct: records.filter((r) => r.correct).length,
    wrongWordIds: records.filter((r) => !r.correct).map((r) => r.wordId),
  };
}

export type AnswerPayload = { word_id: string; is_correct: boolean }[];

// 제출 데이터: 세션 단어마다 정확히 한 번씩 답했을 때만 만든다(서버도 같은 검사를 한다)
export function buildAnswerPayload(
  words: readonly StudyWord[],
  records: readonly AnswerRecord[],
): AnswerPayload | null {
  if (records.length !== words.length) return null;
  const ids = new Set(words.map((w) => w.id));
  const seen = new Set<string>();
  for (const r of records) {
    if (!ids.has(r.wordId) || seen.has(r.wordId)) return null;
    seen.add(r.wordId);
  }
  return records.map((r) => ({ word_id: r.wordId, is_correct: r.correct }));
}

export type SubmitResult =
  | { status: "ok"; correct: number; total: number }
  | { status: "already_submitted" | "not_found" | "invalid_answers" | "not_authenticated" };

export function parseSubmitResult(raw: unknown): SubmitResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "ok") {
    if (typeof raw.correct !== "number" || typeof raw.total !== "number") return null;
    return { status, correct: raw.correct, total: raw.total };
  }
  if (
    status === "already_submitted" ||
    status === "not_found" ||
    status === "invalid_answers" ||
    status === "not_authenticated"
  ) {
    return { status };
  }
  return null;
}
