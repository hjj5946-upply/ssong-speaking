// 사용자 학습 설정(서버 ssong_user_settings)의 형식과 저장 결과 코드. DB 함수 ssong_save_settings 와 같은 규칙.
import {
  isLangId,
  isLevel,
  isPurposeId,
  type LangId,
  type Level,
  type PurposeId,
} from "@/lib/onboarding/options";

export type UserSettings = { lang: LangId; purpose: PurposeId; level: Level };

export const SAVE_SETTINGS_RESULTS = [
  "ok",
  "not_authenticated",
  "not_registered",
  "invalid_lang",
  "invalid_purpose",
  "invalid_level",
] as const;
export type SaveSettingsResult = (typeof SAVE_SETTINGS_RESULTS)[number];

export function isSaveSettingsResult(value: unknown): value is SaveSettingsResult {
  return typeof value === "string" && (SAVE_SETTINGS_RESULTS as readonly string[]).includes(value);
}

// DB 행 → 설정. 모르는 값이 들어 있으면 null (화면이 깨지지 않게)
export function parseSettingsRow(row: unknown): UserSettings | null {
  if (typeof row !== "object" || row === null) return null;
  const r = row as Record<string, unknown>;
  if (!isLangId(r.lang) || !isPurposeId(r.purpose) || !isLevel(r.level)) return null;
  return { lang: r.lang, purpose: r.purpose, level: r.level };
}
