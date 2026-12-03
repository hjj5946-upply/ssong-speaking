// 문장 만들기(단어 순서 맞추기) 세션: 서버 응답 해석과 조각 조립 상태 (순수 함수).
// 문장 선정·조각 섞기·정오 판정·XP·하루 상한은 서버(ssong_start_build / ssong_answer_build / ssong_finish_build)가 한다.
// 화면은 문항마다 "고른 조각 id 순서"만 보낸다. 정답 문장은 답한 뒤 서버 응답으로만 받는다.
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

// ---- 시작 ----

/** 조각 하나. id 는 서버가 정한 번호(표시 순서), 원래 위치와 관계없다 */
export type BuildPiece = { id: number; text: string };

/** 답한 문항의 결과 (서버 판정) */
export type BuildAnswer = { correct: boolean; sentence: string; translation: string };

export type BuildItem = {
  /** 문항 번호 (1부터) */
  ord: number;
  translation: string;
  pieces: BuildPiece[];
  /** 이어하기로 받은 세트에서 이미 답한 문항이면 결과, 아니면 null */
  answer: BuildAnswer | null;
};

export type StartedBuild = {
  sessionId: string;
  resumed: boolean;
  filledFromDaily: boolean;
  lang: LangId;
  level: Level;
  purpose: PurposeId;
  items: BuildItem[];
  dailyCap: number;
  /** 시작 시점에 오늘(KST) 이미 받은 문장 만들기 XP */
  todayBuildXp: number;
};

export type StartBuildResult =
  | { status: "ok"; session: StartedBuild }
  | { status: "no_content"; lang: LangId; level: Level; purpose: PurposeId }
  | { status: "no_settings" | "not_registered" | "not_authenticated" };

function parsePieces(raw: unknown): BuildPiece[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const pieces: BuildPiece[] = [];
  const ids = new Set<number>();
  for (const p of raw) {
    if (!isRecord(p) || !isCount(p.id) || typeof p.text !== "string" || ids.has(p.id)) return null;
    ids.add(p.id);
    pieces.push({ id: p.id, text: p.text });
  }
  return pieces;
}

export function parseStartBuild(raw: unknown): StartBuildResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "no_settings" || status === "not_registered" || status === "not_authenticated") return { status };
  if (status === "no_content") {
    if (!isLangId(raw.lang) || !isLevel(raw.level) || !isPurposeId(raw.purpose)) return null;
    return { status, lang: raw.lang, level: raw.level, purpose: raw.purpose };
  }
  if (status !== "ok") return null;
  const { session_id: sessionId, lang, level, purpose } = raw;
  if (!isText(sessionId) || !isLangId(lang) || !isLevel(level) || !isPurposeId(purpose)) return null;
  if (typeof raw.resumed !== "boolean" || typeof raw.filled_from_daily !== "boolean") return null;
  if (!isCount(raw.daily_cap) || !isCount(raw.today_build_xp)) return null;
  if (!Array.isArray(raw.items) || raw.items.length === 0) return null;
  const items: BuildItem[] = [];
  for (const item of raw.items) {
    if (!isRecord(item) || !isCount(item.ord) || typeof item.translation !== "string") return null;
    const pieces = parsePieces(item.pieces);
    if (!pieces || typeof item.answered !== "boolean") return null;
    let answer: BuildAnswer | null = null;
    if (item.answered) {
      if (typeof item.correct !== "boolean" || !isText(item.sentence)) return null;
      answer = { correct: item.correct, sentence: item.sentence, translation: item.translation };
    }
    items.push({ ord: item.ord, translation: item.translation, pieces, answer });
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
      todayBuildXp: raw.today_build_xp,
    },
  };
}

// ---- 답변 ----

export type AnswerBuildResult =
  | ({ status: "ok" | "already_answered"; ord: number } & BuildAnswer)
  | { status: "not_found" | "invalid_order" | "finished" | "expired" | "not_authenticated" };

export function parseAnswerBuild(raw: unknown): AnswerBuildResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (
    status === "not_found" ||
    status === "invalid_order" ||
    status === "finished" ||
    status === "expired" ||
    status === "not_authenticated"
  ) {
    return { status };
  }
  if (status !== "ok" && status !== "already_answered") return null;
  if (!isCount(raw.ord) || typeof raw.correct !== "boolean" || !isText(raw.sentence)) return null;
  if (typeof raw.translation !== "string") return null;
  return { status, ord: raw.ord, correct: raw.correct, sentence: raw.sentence, translation: raw.translation };
}

// ---- 마감 결과 ----

export type BuildResultItem = {
  ord: number;
  sentence: string;
  translation: string;
  answered: boolean;
  correct: boolean;
};

export type BuildXp = {
  /** 정답 XP (상한 적용 후) */
  sentence: number;
  bonus: number;
  total: number;
  /** 상한이 없었다면 받았을 XP */
  full: number;
  /** 하루 상한 때문에 덜 받았는지 */
  capped: boolean;
};

export type FinishedBuild = {
  total: number;
  correct: number;
  /** 모든 문항에 답하고 마감했는지 (세트 완료 보너스 조건) */
  completed: boolean;
  results: BuildResultItem[];
  xp: BuildXp;
  dailyCap: number;
  /** 지금까지 오늘(KST) 받은 문장 만들기 XP */
  todayBuildXp: number;
};

export type FinishBuildResult =
  | ({ status: "ok" | "already_finished" } & FinishedBuild)
  | { status: "not_found" | "not_authenticated" };

export function parseFinishBuild(raw: unknown): FinishBuildResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "not_found" || status === "not_authenticated") return { status };
  if (status !== "ok" && status !== "already_finished") return null;
  const { total, correct, xp_sentence: sentence, xp_bonus: bonus, xp_total: xpTotal, xp_full: full } = raw;
  if (!isCount(total) || !isCount(correct) || typeof raw.completed !== "boolean" || !Array.isArray(raw.results)) {
    return null;
  }
  if (!isCount(sentence) || !isCount(bonus) || !isCount(xpTotal) || !isCount(full) || sentence + bonus !== xpTotal) {
    return null;
  }
  if (typeof raw.capped !== "boolean" || !isCount(raw.daily_cap) || !isCount(raw.today_build_xp)) return null;
  const results: BuildResultItem[] = [];
  for (const item of raw.results) {
    if (!isRecord(item) || !isCount(item.ord) || !isText(item.sentence) || typeof item.translation !== "string") {
      return null;
    }
    if (typeof item.answered !== "boolean" || typeof item.correct !== "boolean") return null;
    results.push({
      ord: item.ord,
      sentence: item.sentence,
      translation: item.translation,
      answered: item.answered,
      correct: item.correct,
    });
  }
  return {
    status,
    total,
    correct,
    completed: raw.completed,
    results,
    xp: { sentence, bonus, total: xpTotal, full, capped: raw.capped },
    dailyCap: raw.daily_cap,
    todayBuildXp: raw.today_build_xp,
  };
}

// ---- 조각 조립 (화면 상태) ----

/** 아래 조각 버튼을 눌렀을 때: 문장 영역 끝에 붙인다. 없는 조각·이미 놓은 조각이면 그대로 */
export function placePiece(pieces: readonly BuildPiece[], placed: readonly number[], id: number): number[] {
  if (!pieces.some((p) => p.id === id) || placed.includes(id)) return [...placed];
  return [...placed, id];
}

/** 문장 영역의 조각을 눌렀을 때: 빼서 아래로 되돌린다 (뒤 조각들은 앞으로 당겨진다) */
export function removePiece(placed: readonly number[], id: number): number[] {
  return placed.filter((p) => p !== id);
}

/** 아직 놓지 않은 조각 (서버가 준 표시 순서 그대로) */
export function remainingPieces(pieces: readonly BuildPiece[], placed: readonly number[]): BuildPiece[] {
  return pieces.filter((p) => !placed.includes(p.id));
}

/** 문장 영역에 놓인 조각 (놓은 순서) */
export function placedPieces(pieces: readonly BuildPiece[], placed: readonly number[]): BuildPiece[] {
  const byId = new Map(pieces.map((p) => [p.id, p]));
  return placed.flatMap((id) => {
    const p = byId.get(id);
    return p ? [p] : [];
  });
}

/** [확인] 활성화: 모든 조각을 한 번씩 놓았을 때 */
export function canCheck(pieces: readonly BuildPiece[], placed: readonly number[]): boolean {
  if (placed.length !== pieces.length || new Set(placed).size !== placed.length) return false;
  return placed.every((id) => pieces.some((p) => p.id === id));
}

/** 이어하기: 처음으로 답하지 않은 문항의 위치. 모두 답했으면 -1 */
export function firstUnanswered(items: readonly BuildItem[]): number {
  return items.findIndex((item) => item.answer === null);
}

/** 결과 화면의 상한 안내. 상한에 걸리지 않았으면 null */
export function buildCapNotice(xp: BuildXp, dailyCap: number): string | null {
  if (!xp.capped) return null;
  return `문장 만들기 XP는 하루 ${dailyCap} XP까지 받을 수 있어요. 오늘 상한에 닿아 ${xp.full - xp.total} XP는 받지 못했어요. 푼 기록과 출석은 그대로 남아요.`;
}
