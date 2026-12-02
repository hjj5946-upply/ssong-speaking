// 말하기 연습 세션: 서버 응답 해석, 제출 데이터, 표시 문구 (순수 함수).
// 문장 선정·채점·통과 판정·XP·하루 상한은 서버(ssong_start_speaking / ssong_submit_speaking)가 한다.
// 화면은 문장별로 "인식된 텍스트(가장 잘 맞은 시도)" 또는 "자기 평가 결과"와 시도 횟수만 보낸다.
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

/** 서버가 받는 인식 텍스트 최대 길이 (ssong_submit_speaking 검증과 같은 값) */
export const MAX_TRANSCRIPT_LENGTH = 500;
/** 서버가 받는 시도 횟수 최대값 */
export const MAX_ATTEMPTS = 99;

export type SpeakingSentence = { id: string; sentence: string; translation: string };

export type StartedSpeaking = {
  sessionId: string;
  resumed: boolean;
  filledFromDaily: boolean;
  lang: LangId;
  level: Level;
  purpose: PurposeId;
  sentences: SpeakingSentence[];
  passScore: number;
  dailyCap: number;
  /** 시작 시점에 오늘(KST) 이미 받은 말하기 XP */
  todaySpeakingXp: number;
};

export type StartSpeakingResult =
  | { status: "ok"; session: StartedSpeaking }
  | { status: "no_content"; lang: LangId; level: Level; purpose: PurposeId }
  | { status: "no_settings" | "not_registered" | "not_authenticated" };

export function parseStartSpeaking(raw: unknown): StartSpeakingResult | null {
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
  if (!isCount(raw.pass_score) || !isCount(raw.daily_cap) || !isCount(raw.today_speaking_xp)) return null;
  if (!Array.isArray(raw.sentences) || raw.sentences.length === 0) return null;
  const sentences: SpeakingSentence[] = [];
  for (const item of raw.sentences) {
    if (!isRecord(item) || !isText(item.id) || !isText(item.sentence) || !isText(item.translation)) return null;
    sentences.push({ id: item.id, sentence: item.sentence, translation: item.translation });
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
      sentences,
      passScore: raw.pass_score,
      dailyCap: raw.daily_cap,
      todaySpeakingXp: raw.today_speaking_xp,
    },
  };
}

// ---- 제출 ----

/** 문장 하나의 기록 (화면 상태). stt: 가장 잘 맞은 인식 텍스트(없으면 null = 말하지 않음) */
export type SpeakingAnswer =
  | { sentenceId: string; mode: "stt"; transcript: string | null; attempts: number }
  | { sentenceId: string; mode: "self"; selfPassed: boolean; attempts: number };

export type SpeakingPayload = (
  | { sentence_id: string; mode: "stt"; transcript: string | null; attempts: number }
  | { sentence_id: string; mode: "self"; self_passed: boolean; attempts: number }
)[];

function clampAttempts(n: number): number {
  return Math.min(Math.max(Math.trunc(Number.isFinite(n) ? n : 0), 0), MAX_ATTEMPTS);
}

/** 세션 문장 순서대로 제출 데이터를 만든다. 기록이 없는 문장은 "말하지 않음"(stt, null)으로 보낸다 */
export function buildSpeakingPayload(
  sentences: readonly SpeakingSentence[],
  answers: ReadonlyMap<string, SpeakingAnswer>,
): SpeakingPayload {
  return sentences.map((s) => {
    const a = answers.get(s.id);
    if (!a) return { sentence_id: s.id, mode: "stt", transcript: null, attempts: 0 };
    if (a.mode === "self") {
      return { sentence_id: s.id, mode: "self", self_passed: a.selfPassed, attempts: clampAttempts(a.attempts) };
    }
    const transcript = a.transcript === null ? null : a.transcript.slice(0, MAX_TRANSCRIPT_LENGTH);
    return { sentence_id: s.id, mode: "stt", transcript, attempts: clampAttempts(a.attempts) };
  });
}

// ---- 제출 결과 ----

export type SpeakingResultItem = {
  sentenceId: string;
  sentence: string;
  translation: string;
  mode: "stt" | "self";
  /** 0~100. 자기 평가는 null */
  score: number | null;
  passed: boolean;
  attempts: number;
};

export type SpeakingXp = {
  /** 문장 XP (상한 적용 후) */
  sentence: number;
  bonus: number;
  total: number;
  /** 상한이 없었다면 받았을 XP */
  full: number;
  /** 하루 상한 때문에 덜 받았는지 */
  capped: boolean;
};

export type SubmittedSpeaking = {
  total: number;
  passed: number;
  results: SpeakingResultItem[];
  xp: SpeakingXp;
  dailyCap: number;
  /** 지금까지 오늘(KST) 받은 말하기 XP */
  todaySpeakingXp: number;
};

export type SubmitSpeakingResult =
  | ({ status: "ok" | "already_submitted" } & SubmittedSpeaking)
  | { status: "not_found" | "invalid_results" | "not_authenticated" };

export function parseSubmitSpeaking(raw: unknown): SubmitSpeakingResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "not_found" || status === "invalid_results" || status === "not_authenticated") return { status };
  if (status !== "ok" && status !== "already_submitted") return null;
  const { total, passed, xp_sentence: sentence, xp_bonus: bonus, xp_total: xpTotal, xp_full: full } = raw;
  if (!isCount(total) || !isCount(passed) || !Array.isArray(raw.results)) return null;
  if (!isCount(sentence) || !isCount(bonus) || !isCount(xpTotal) || !isCount(full) || sentence + bonus !== xpTotal) {
    return null;
  }
  if (typeof raw.capped !== "boolean" || !isCount(raw.daily_cap) || !isCount(raw.today_speaking_xp)) return null;
  const results: SpeakingResultItem[] = [];
  for (const item of raw.results) {
    if (!isRecord(item) || !isText(item.sentence_id) || !isText(item.sentence) || typeof item.translation !== "string") {
      return null;
    }
    if (item.mode !== "stt" && item.mode !== "self") return null;
    const score = item.score === null ? null : isCount(item.score) && item.score <= 100 ? item.score : undefined;
    if (score === undefined || typeof item.passed !== "boolean" || !isCount(item.attempts)) return null;
    results.push({
      sentenceId: item.sentence_id,
      sentence: item.sentence,
      translation: item.translation,
      mode: item.mode,
      score,
      passed: item.passed,
      attempts: item.attempts,
    });
  }
  return {
    status,
    total,
    passed,
    results,
    xp: { sentence, bonus, total: xpTotal, full, capped: raw.capped },
    dailyCap: raw.daily_cap,
    todaySpeakingXp: raw.today_speaking_xp,
  };
}

// ---- 음성 인식 오류 안내 ----

/** 음성 인식 오류 종류 → 화면 안내. switchToSelf: 자기 평가로 바꾸기를 권할지 */
export type SttErrorGuide = { message: string; switchToSelf: boolean };

/**
 * SpeechError.code (브라우저 SpeechRecognition 오류 코드 + 우리 코드) → 안내 문구.
 * - not-allowed / service-not-allowed: 마이크 권한 거부(또는 iOS 받아쓰기 꺼짐) → 자기 평가 권유
 * - no-speech / no-result / nomatch: 소리를 못 들음 → 다시 말하기
 * - network: 인식 서버 연결 실패 → 다시 시도 또는 자기 평가
 * - audio-capture: 마이크 없음·사용 중
 * - aborted: 사용자가 멈춤 또는 다른 화면 이동 → 조용히 다시 시도
 */
export function sttErrorGuide(code: string): SttErrorGuide {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return {
        message: "마이크를 쓸 수 없어요. 브라우저 설정에서 마이크를 허용하거나, 스스로 평가하기로 이어서 해 주세요.",
        switchToSelf: true,
      };
    case "no-speech":
    case "no-result":
    case "nomatch":
      return { message: "목소리가 들리지 않았어요. [말하기]를 누른 뒤 조금 더 크게 말해 주세요.", switchToSelf: false };
    case "network":
      return {
        message: "음성 인식 서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도하거나, 스스로 평가해 주세요.",
        switchToSelf: true,
      };
    case "audio-capture":
      return {
        message: "마이크를 찾지 못했어요. 다른 앱이 마이크를 쓰고 있지 않은지 확인해 주세요.",
        switchToSelf: true,
      };
    case "aborted":
      return { message: "말하기가 중간에 멈췄어요. 다시 눌러 주세요.", switchToSelf: false };
    case "not-supported":
      return { message: "이 브라우저는 음성 인식을 지원하지 않아요. 스스로 평가하기로 진행해요.", switchToSelf: true };
    default:
      return { message: "음성 인식이 잘 되지 않았어요. 다시 시도하거나 스스로 평가해 주세요.", switchToSelf: true };
  }
}

/** 결과 화면의 상한 안내. 상한에 걸리지 않았으면 null */
export function capNotice(xp: SpeakingXp, dailyCap: number): string | null {
  if (!xp.capped) return null;
  return `말하기 XP는 하루 ${dailyCap} XP까지 받을 수 있어요. 오늘 상한에 닿아 ${xp.full - xp.total} XP는 받지 못했어요. 연습 기록과 출석은 그대로 남아요.`;
}
