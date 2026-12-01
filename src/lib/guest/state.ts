// 게스트(비로그인) 온보딩 상태. 브라우저 localStorage 키 하나에 JSON 으로 저장한다.
// 이 파일은 순수 함수만 둔다(저장소 접근은 src/features/guest/storage.ts).
import {
  isLevel,
  isPurposeId,
  isSelectableLang,
  type LangId,
  type Level,
  type PurposeId,
} from "@/lib/onboarding/options";

export const GUEST_STORAGE_KEY = "ssong_guest_v1";
export const GUEST_SCHEMA_VERSION = 1;

export type GuestState = {
  version: typeof GUEST_SCHEMA_VERSION;
  lang: LangId | null;
  purpose: PurposeId | null;
  level: Level | null;
  /** 맛보기 1세트를 끝까지 마쳤는가 (새로고침으로 반복하지 못하게) */
  tasteDone: boolean;
  /** ISO 시각. 한 번도 저장하지 않았으면 null */
  updatedAt: string | null;
};

export type GuestPatch = Partial<Pick<GuestState, "lang" | "purpose" | "level" | "tasteDone">>;

export const EMPTY_GUEST_STATE: GuestState = {
  version: GUEST_SCHEMA_VERSION,
  lang: null,
  purpose: null,
  level: null,
  tasteDone: false,
  updatedAt: null,
};

// 저장된 문자열 → 상태. 깨졌거나 버전이 다르면 빈 상태, 잘못된 칸은 null 로 본다.
export function parseGuestState(raw: string | null): GuestState {
  if (!raw) return EMPTY_GUEST_STATE;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return EMPTY_GUEST_STATE;
  }
  if (typeof data !== "object" || data === null) return EMPTY_GUEST_STATE;
  const record = data as Record<string, unknown>;
  if (record.version !== GUEST_SCHEMA_VERSION) return EMPTY_GUEST_STATE;
  return {
    version: GUEST_SCHEMA_VERSION,
    lang: isSelectableLang(record.lang) ? record.lang : null,
    purpose: isPurposeId(record.purpose) ? record.purpose : null,
    level: isLevel(record.level) ? record.level : null,
    tasteDone: record.tasteDone === true,
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : null,
  };
}

export function serializeGuestState(state: GuestState): string {
  return JSON.stringify(state);
}

export function applyGuestPatch(state: GuestState, patch: GuestPatch, now: Date): GuestState {
  return { ...state, ...patch, version: GUEST_SCHEMA_VERSION, updatedAt: now.toISOString() };
}

// 온보딩 단계 (진행 바 순서)
export const GUEST_STEPS = ["lang", "purpose", "level", "taste"] as const;
export type GuestStep = (typeof GUEST_STEPS)[number];

// 아직 고르지 않은 첫 단계. 모두 골랐으면 "taste"(맛보기).
export function firstMissingStep(state: GuestState): GuestStep {
  if (!state.lang) return "lang";
  if (!state.purpose) return "purpose";
  if (state.level === null) return "level";
  return "taste";
}

// 앞 단계를 다 골랐을 때만 그 단계에 들어갈 수 있다
export function canEnterStep(state: GuestState, step: GuestStep): boolean {
  return GUEST_STEPS.indexOf(step) <= GUEST_STEPS.indexOf(firstMissingStep(state));
}

export function hasGuestProgress(state: GuestState): boolean {
  return state.lang !== null || state.tasteDone;
}

export type PendingSettings = { lang: LangId; purpose: PurposeId; level: Level };

// 로그인 후 서버로 옮길 선택값. 세 값이 모두 있을 때만.
export function pendingSettings(state: GuestState): PendingSettings | null {
  if (!state.lang || !state.purpose || state.level === null) return null;
  return { lang: state.lang, purpose: state.purpose, level: state.level };
}

// 이관이 끝났거나 버릴 때: 선택값만 지우고 맛보기 완료 표시는 남긴다
export function clearPendingSettings(state: GuestState, now: Date): GuestState {
  return applyGuestPatch(state, { lang: null, purpose: null, level: null }, now);
}
