// 문장 퀴즈(문장 뜻 고르기·문장 빈칸)와 문장 복습 세션: 서버 응답 해석과 화면 도우미 (순수 함수).
// 문장 선정·문항 만들기·정오 판정·복습 간격·XP·하루 상한은 서버
// (ssong_start_sentence_quiz / ssong_start_sentence_review / ssong_answer_sentence_quiz / ssong_finish_sentence_quiz)가 한다.
// 화면은 문항마다 "고른 보기 번호"만 보낸다. 정답은 답한 뒤 서버 응답으로만 받는다.
import { BLANK_MARK } from "@/lib/learn/session";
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

/** 세션 종류: 학습 탭 문장 퀴즈 | 복습 탭 문장 복습 */
export type SentenceQuizKind = "quiz" | "review";

/** 문항 유형: 영어 문장 → 한국어 뜻 고르기 | 빈칸 문장 → 단어 고르기 */
export type SentenceQuizType = "meaning" | "blank";

function isKind(value: unknown): value is SentenceQuizKind {
  return value === "quiz" || value === "review";
}

function isType(value: unknown): value is SentenceQuizType {
  return value === "meaning" || value === "blank";
}

// ---- 시작 ----

/** 답한 문항의 결과 (서버 판정) */
export type SentenceQuizAnswer = {
  choice: number;
  /** 정답 보기 번호 */
  answer: number;
  correct: boolean;
  sentence: string;
  translation: string;
};

export type SentenceQuizItem = {
  /** 문항 번호 (1부터) */
  ord: number;
  /** 문항 유형별 문제 내용 */
  prompt: { type: "meaning"; sentence: string } | { type: "blank"; blankSentence: string; translation: string };
  choices: string[];
  /** 이어하기로 받은 세트에서 이미 답한 문항이면 결과, 아니면 null */
  answer: SentenceQuizAnswer | null;
};

export type StartedSentenceQuiz = {
  sessionId: string;
  kind: SentenceQuizKind;
  resumed: boolean;
  filledFromDaily: boolean;
  lang: LangId;
  level: Level;
  purpose: PurposeId;
  items: SentenceQuizItem[];
  dailyCap: number;
  /** 시작 시점에 오늘(KST) 이미 받은 문장 퀴즈 XP (문장 복습 포함) */
  todayXp: number;
};

export type StartSentenceQuizResult =
  | { status: "ok"; session: StartedSentenceQuiz }
  | { status: "no_content"; lang: LangId; level: Level; purpose: PurposeId }
  | { status: "empty" | "no_settings" | "not_registered" | "not_authenticated" };

function parseChoices(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  if (!raw.every(isText)) return null;
  if (new Set(raw).size !== raw.length) return null;
  return raw;
}

function parseAnswerFields(raw: Raw, choiceCount: number): SentenceQuizAnswer | null {
  const { choice, answer, correct, sentence, translation } = raw;
  if (!isCount(choice) || !isCount(answer) || choice >= choiceCount || answer >= choiceCount) return null;
  if (typeof correct !== "boolean" || correct !== (choice === answer)) return null;
  if (!isText(sentence) || !isText(translation)) return null;
  return { choice, answer, correct, sentence, translation };
}

function parseItem(raw: unknown): SentenceQuizItem | null {
  if (!isRecord(raw) || !isCount(raw.ord) || !isType(raw.type) || typeof raw.answered !== "boolean") return null;
  const choices = parseChoices(raw.choices);
  if (!choices) return null;
  let prompt: SentenceQuizItem["prompt"];
  if (raw.type === "meaning") {
    if (!isText(raw.sentence)) return null;
    prompt = { type: "meaning", sentence: raw.sentence };
  } else {
    if (!isText(raw.blank_sentence) || !raw.blank_sentence.includes(BLANK_MARK) || !isText(raw.translation)) return null;
    prompt = { type: "blank", blankSentence: raw.blank_sentence, translation: raw.translation };
  }
  let answer: SentenceQuizAnswer | null = null;
  if (raw.answered) {
    answer = parseAnswerFields(raw, choices.length);
    if (!answer) return null;
  }
  return { ord: raw.ord, prompt, choices, answer };
}

export function parseStartSentenceQuiz(raw: unknown): StartSentenceQuizResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "empty" || status === "no_settings" || status === "not_registered" || status === "not_authenticated") {
    return { status };
  }
  if (status === "no_content") {
    if (!isLangId(raw.lang) || !isLevel(raw.level) || !isPurposeId(raw.purpose)) return null;
    return { status, lang: raw.lang, level: raw.level, purpose: raw.purpose };
  }
  if (status !== "ok") return null;
  const { session_id: sessionId, kind, lang, level, purpose } = raw;
  if (!isText(sessionId) || !isKind(kind) || !isLangId(lang) || !isLevel(level) || !isPurposeId(purpose)) return null;
  if (typeof raw.resumed !== "boolean" || typeof raw.filled_from_daily !== "boolean") return null;
  if (!isCount(raw.daily_cap) || !isCount(raw.today_squiz_xp)) return null;
  if (!Array.isArray(raw.items) || raw.items.length === 0) return null;
  const items: SentenceQuizItem[] = [];
  for (const rawItem of raw.items) {
    const item = parseItem(rawItem);
    if (!item) return null;
    items.push(item);
  }
  return {
    status: "ok",
    session: {
      sessionId,
      kind,
      resumed: raw.resumed,
      filledFromDaily: raw.filled_from_daily,
      lang,
      level,
      purpose,
      items,
      dailyCap: raw.daily_cap,
      todayXp: raw.today_squiz_xp,
    },
  };
}

// ---- 답변 ----

export type AnswerSentenceQuizResult =
  | ({ status: "ok" | "already_answered"; ord: number } & SentenceQuizAnswer)
  | { status: "not_found" | "invalid_choice" | "finished" | "expired" | "not_authenticated" };

/** choiceCount: 그 문항의 보기 수 (정답·고른 번호가 범위 안인지 확인) */
export function parseAnswerSentenceQuiz(raw: unknown, choiceCount: number): AnswerSentenceQuizResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (
    status === "not_found" ||
    status === "invalid_choice" ||
    status === "finished" ||
    status === "expired" ||
    status === "not_authenticated"
  ) {
    return { status };
  }
  if (status !== "ok" && status !== "already_answered") return null;
  if (!isCount(raw.ord)) return null;
  const answer = parseAnswerFields(raw, choiceCount);
  if (!answer) return null;
  return { status, ord: raw.ord, ...answer };
}

// ---- 마감 결과 ----

export type SentenceQuizResultItem = {
  ord: number;
  type: SentenceQuizType;
  sentence: string;
  translation: string;
  answered: boolean;
  correct: boolean;
};

export type SentenceQuizXp = {
  /** 정답 XP (상한 적용 후) */
  sentence: number;
  bonus: number;
  total: number;
  /** 상한이 없었다면 받았을 XP */
  full: number;
  /** 하루 상한 때문에 덜 받았는지 */
  capped: boolean;
};

export type FinishedSentenceQuiz = {
  kind: SentenceQuizKind;
  total: number;
  correct: number;
  /** 모든 문항에 답하고 마감했는지 (세트 완료 보너스·출석 조건) */
  completed: boolean;
  results: SentenceQuizResultItem[];
  xp: SentenceQuizXp;
  dailyCap: number;
  /** 지금까지 오늘(KST) 받은 문장 퀴즈 XP (문장 복습 포함) */
  todayXp: number;
};

export type FinishSentenceQuizResult =
  | ({ status: "ok" | "already_finished" } & FinishedSentenceQuiz)
  | { status: "not_found" | "not_authenticated" };

export function parseFinishSentenceQuiz(raw: unknown): FinishSentenceQuizResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "not_found" || status === "not_authenticated") return { status };
  if (status !== "ok" && status !== "already_finished") return null;
  const { kind, total, correct, xp_sentence: sentence, xp_bonus: bonus, xp_total: xpTotal, xp_full: full } = raw;
  if (!isKind(kind) || !isCount(total) || !isCount(correct) || typeof raw.completed !== "boolean") return null;
  if (!Array.isArray(raw.results)) return null;
  if (!isCount(sentence) || !isCount(bonus) || !isCount(xpTotal) || !isCount(full) || sentence + bonus !== xpTotal) {
    return null;
  }
  if (typeof raw.capped !== "boolean" || !isCount(raw.daily_cap) || !isCount(raw.today_squiz_xp)) return null;
  const results: SentenceQuizResultItem[] = [];
  for (const item of raw.results) {
    if (!isRecord(item) || !isCount(item.ord) || !isType(item.type)) return null;
    if (!isText(item.sentence) || !isText(item.translation)) return null;
    if (typeof item.answered !== "boolean" || typeof item.correct !== "boolean") return null;
    results.push({
      ord: item.ord,
      type: item.type,
      sentence: item.sentence,
      translation: item.translation,
      answered: item.answered,
      correct: item.correct,
    });
  }
  return {
    status,
    kind,
    total,
    correct,
    completed: raw.completed,
    results,
    xp: { sentence, bonus, total: xpTotal, full, capped: raw.capped },
    dailyCap: raw.daily_cap,
    todayXp: raw.today_squiz_xp,
  };
}

// ---- 화면 도우미 ----

/** 이어하기: 처음으로 답하지 않은 문항의 위치. 모두 답했으면 -1 */
export function firstUnansweredItem(items: readonly SentenceQuizItem[]): number {
  return items.findIndex((item) => item.answer === null);
}

/** 보기 하나의 표시 상태. 답하기 전에는 고른 보기만, 답한 뒤에는 정답·내가 고른 오답을 표시한다 */
export function choiceMark(
  index: number,
  picked: number | null,
  answer: SentenceQuizAnswer | null,
): "correct" | "wrong" | "selected" | null {
  if (answer) {
    if (index === answer.answer) return "correct";
    if (index === answer.choice) return "wrong";
    return null;
  }
  return index === picked ? "selected" : null;
}

/** 틀린(또는 풀지 않은) 문장만: 결과 화면의 복기 목록 */
export function missedResults(results: readonly SentenceQuizResultItem[]): SentenceQuizResultItem[] {
  return results.filter((r) => !r.correct);
}

/** 결과 화면의 상한 안내. 상한에 걸리지 않았으면 null */
export function sentenceQuizCapNotice(xp: SentenceQuizXp, dailyCap: number): string | null {
  if (!xp.capped) return null;
  return `문장 퀴즈·문장 복습 XP는 합쳐서 하루 ${dailyCap} XP까지 받을 수 있어요. 오늘 상한에 닿아 ${xp.full - xp.total} XP는 받지 못했어요. 푼 기록과 출석은 그대로 남아요.`;
}

/** 문항 유형별 제목 */
export const SENTENCE_QUIZ_TITLE: Record<SentenceQuizType, string> = {
  meaning: "문장의 뜻을 골라 보세요",
  blank: "빈칸에 들어갈 단어를 골라 보세요",
};
