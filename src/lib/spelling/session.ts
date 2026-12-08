// 철자 쓰기 연습 세션: 서버 응답 해석과 입력 처리 도우미 (순수 함수).
// 단어 선정·채점(대소문자·앞뒤 공백 무시, 철자 정확히 일치)·XP·하루 상한은 서버
// (ssong_start_spelling / ssong_answer_spelling / ssong_finish_spelling)가 한다.
// 화면은 문항마다 "입력한 글자"만 보낸다. 정답 단어는 답한 뒤 서버 응답으로만 받는다.
// 입력한 글자는 서버에 저장되지 않는다(정답 여부만 기록). 복습(SRS)에도 반영되지 않는다.
import {
  isLangId,
  isLevel,
  isPurposeId,
  type LangId,
  type Level,
  type PurposeId,
} from "@/lib/onboarding/options";

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** 서버 규칙 값(ssong_spell_rules().max_input)과 같은 입력 최대 길이. 넘으면 보내지 않는다 */
export const SPELLING_MAX_INPUT = 64;

// ---- 시작 ----

/** 답한 문항의 결과 (서버 채점) */
export type SpellingAnswer = {
  correct: boolean;
  /** 정답 단어 (답한 뒤에만 받는다) */
  word: string;
};

export type SpellingItem = {
  /** 문항 번호 (1부터) */
  ord: number;
  /** 한국어 뜻 (문제) */
  meaning: string;
  /** 정답 글자 수 (밑줄 칸 수) */
  length: number;
  /** 이어하기로 받은 세트에서 이미 답한 문항이면 결과, 아니면 null */
  answer: SpellingAnswer | null;
};

export type StartedSpelling = {
  sessionId: string;
  resumed: boolean;
  filledFromDaily: boolean;
  lang: LangId;
  level: Level;
  purpose: PurposeId;
  items: SpellingItem[];
  dailyCap: number;
  /** 시작 시점에 오늘(KST) 이미 받은 철자 쓰기 XP */
  todayXp: number;
};

export type StartSpellingResult =
  | { status: "ok"; session: StartedSpelling }
  | { status: "no_content"; lang: LangId; level: Level; purpose: PurposeId }
  | { status: "no_settings" | "not_registered" | "not_authenticated" };

function parseItem(raw: unknown): SpellingItem | null {
  if (!isRecord(raw) || !isCount(raw.ord) || !isText(raw.meaning) || typeof raw.answered !== "boolean") return null;
  if (!isCount(raw.length) || raw.length === 0) return null;
  let answer: SpellingAnswer | null = null;
  if (raw.answered) {
    if (typeof raw.correct !== "boolean" || !isText(raw.word) || raw.word.length !== raw.length) return null;
    answer = { correct: raw.correct, word: raw.word };
  } else if ("word" in raw) {
    // 답하기 전 문항에 정답이 들어 있으면 서버 규칙 위반: 받지 않는다
    return null;
  }
  return { ord: raw.ord, meaning: raw.meaning, length: raw.length, answer };
}

export function parseStartSpelling(raw: unknown): StartSpellingResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "no_settings" || status === "not_registered" || status === "not_authenticated") {
    return { status };
  }
  if (status === "no_content") {
    if (!isLangId(raw.lang) || !isLevel(raw.level) || !isPurposeId(raw.purpose)) return null;
    return { status, lang: raw.lang, level: raw.level, purpose: raw.purpose };
  }
  if (status !== "ok") return null;
  const { session_id: sessionId, lang, level, purpose } = raw;
  if (!isText(sessionId) || !isLangId(lang) || !isLevel(level) || !isPurposeId(purpose)) return null;
  if (typeof raw.resumed !== "boolean" || typeof raw.filled_from_daily !== "boolean") return null;
  if (!isCount(raw.daily_cap) || !isCount(raw.today_spell_xp)) return null;
  if (!Array.isArray(raw.items) || raw.items.length === 0) return null;
  const items: SpellingItem[] = [];
  for (const rawItem of raw.items) {
    const item = parseItem(rawItem);
    if (!item) return null;
    items.push(item);
  }
  return {
    status: "ok",
    session: {
      sessionId,
      resumed: raw.resumed,
      filledFromDaily: raw.filled_from_daily,
      lang,
      level,
      purpose,
      items,
      dailyCap: raw.daily_cap,
      todayXp: raw.today_spell_xp,
    },
  };
}

// ---- 답변 ----

export type AnswerSpellingResult =
  | ({ status: "ok" | "already_answered"; ord: number; meaning: string } & SpellingAnswer)
  | { status: "not_found" | "invalid_input" | "finished" | "expired" | "not_authenticated" };

export function parseAnswerSpelling(raw: unknown): AnswerSpellingResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (
    status === "not_found" ||
    status === "invalid_input" ||
    status === "finished" ||
    status === "expired" ||
    status === "not_authenticated"
  ) {
    return { status };
  }
  if (status !== "ok" && status !== "already_answered") return null;
  if (!isCount(raw.ord) || typeof raw.correct !== "boolean" || !isText(raw.word) || !isText(raw.meaning)) return null;
  return { status, ord: raw.ord, correct: raw.correct, word: raw.word, meaning: raw.meaning };
}

// ---- 마감 결과 ----

export type SpellingResultItem = {
  ord: number;
  word: string;
  meaning: string;
  answered: boolean;
  correct: boolean;
};

export type SpellingXp = {
  /** 정답 XP (상한 적용 후) */
  word: number;
  bonus: number;
  total: number;
  /** 상한이 없었다면 받았을 XP */
  full: number;
  /** 하루 상한 때문에 덜 받았는지 */
  capped: boolean;
};

export type FinishedSpelling = {
  total: number;
  correct: number;
  /** 모든 문항에 답하고 마감했는지 (세트 완료 보너스·출석 조건) */
  completed: boolean;
  results: SpellingResultItem[];
  xp: SpellingXp;
  dailyCap: number;
  /** 지금까지 오늘(KST) 받은 철자 쓰기 XP */
  todayXp: number;
};

export type FinishSpellingResult =
  | ({ status: "ok" | "already_finished" } & FinishedSpelling)
  | { status: "not_found" | "not_authenticated" };

export function parseFinishSpelling(raw: unknown): FinishSpellingResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "not_found" || status === "not_authenticated") return { status };
  if (status !== "ok" && status !== "already_finished") return null;
  const { total, correct, xp_word: word, xp_bonus: bonus, xp_total: xpTotal, xp_full: full } = raw;
  if (!isCount(total) || !isCount(correct) || typeof raw.completed !== "boolean") return null;
  if (!Array.isArray(raw.results)) return null;
  if (!isCount(word) || !isCount(bonus) || !isCount(xpTotal) || !isCount(full) || word + bonus !== xpTotal) return null;
  if (typeof raw.capped !== "boolean" || !isCount(raw.daily_cap) || !isCount(raw.today_spell_xp)) return null;
  const results: SpellingResultItem[] = [];
  for (const item of raw.results) {
    if (!isRecord(item) || !isCount(item.ord) || !isText(item.word) || !isText(item.meaning)) return null;
    if (typeof item.answered !== "boolean" || typeof item.correct !== "boolean") return null;
    results.push({ ord: item.ord, word: item.word, meaning: item.meaning, answered: item.answered, correct: item.correct });
  }
  return {
    status,
    total,
    correct,
    completed: raw.completed,
    results,
    xp: { word, bonus, total: xpTotal, full, capped: raw.capped },
    dailyCap: raw.daily_cap,
    todayXp: raw.today_spell_xp,
  };
}

// ---- 입력 처리 ----

/** 입력칸 상태: 보낼 수 있는지, 안내가 필요한지. 채점은 하지 않는다(서버가 한다) */
export type SpellingInputCheck = {
  /** 앞뒤 공백을 뗀 글자 (보낼 값의 기준) */
  trimmed: string;
  /** [확인]을 누를 수 있는지 */
  canSubmit: boolean;
  /** 입력 안내: 한글이 섞임 | 너무 김 | 없음 */
  hint: "hangul" | "too_long" | null;
};

const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/;

export function checkSpellingInput(text: string): SpellingInputCheck {
  const trimmed = text.trim();
  if (text.length > SPELLING_MAX_INPUT) return { trimmed, canSubmit: false, hint: "too_long" };
  // 한글이 섞여 있어도 보낼 수는 있다(오답으로 채점). 영어 키보드로 바꾸라는 안내만 한다.
  return { trimmed, canSubmit: trimmed.length > 0, hint: HANGUL.test(text) ? "hangul" : null };
}

/** 밑줄 칸: 정답 글자 수만큼, 입력한 글자(앞뒤 공백 제외)를 앞에서부터 채운다. 넘치는 글자는 칸에 넣지 않는다 */
export function spellingSlots(text: string, length: number): string[] {
  const chars = Array.from(text.trim());
  return Array.from({ length }, (_, i) => chars[i] ?? "");
}

/** 입력한 글자 수(앞뒤 공백 제외)와 정답 글자 수의 비교 문구 */
export function spellingLengthLabel(text: string, length: number): string {
  return `${Array.from(text.trim()).length} / ${length}글자`;
}

// ---- 화면 도우미 ----

/** 이어하기: 처음으로 답하지 않은 문항의 위치. 모두 답했으면 -1 */
export function firstUnansweredSpelling(items: readonly SpellingItem[]): number {
  return items.findIndex((item) => item.answer === null);
}

/** 틀린(또는 풀지 않은) 단어만: 결과 화면의 복기 목록 */
export function missedSpelling(results: readonly SpellingResultItem[]): SpellingResultItem[] {
  return results.filter((r) => !r.correct);
}

/** 결과 화면의 상한 안내. 상한에 걸리지 않았으면 null */
export function spellingCapNotice(xp: SpellingXp, dailyCap: number): string | null {
  if (!xp.capped) return null;
  return `철자 쓰기 XP는 하루 ${dailyCap} XP까지 받을 수 있어요. 오늘 상한에 닿아 ${xp.full - xp.total} XP는 받지 못했어요. 푼 기록과 출석은 그대로 남아요.`;
}
