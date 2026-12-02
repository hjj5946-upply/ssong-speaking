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

// 설정 화면 진입 경로 → 저장 후 돌아갈 곳. 쿼리 ?from=<키> 의 키만 보고, 허용 목록의 고정 경로로만 보낸다
// (주소 값을 그대로 쓰지 않으므로 외부 주소로 이동할 수 없다).
export const SETTINGS_RETURN_PATHS = {
  home: "/home/",
  learn: "/learn/",
} as const;
export type SettingsFrom = keyof typeof SETTINGS_RETURN_PATHS;

/** 진입 경로 표시를 붙인 설정 화면 주소. 예: settingsHref("/me/settings/", "learn") → "/me/settings/?from=learn" */
export function settingsHref(settingsRoute: string, from: SettingsFrom): string {
  return `${settingsRoute}?from=${from}`;
}

/** 저장 후 이동할 경로. 첫 설정이면 홈, 허용 목록의 진입 경로(home·learn)면 그 화면, 그 외(내 정보·알 수 없는 값)는 내 정보 */
export function settingsReturnPath(search: string, firstTime: boolean): string {
  if (firstTime) return "/home/";
  const from = new URLSearchParams(search).get("from");
  if (from !== null && Object.hasOwn(SETTINGS_RETURN_PATHS, from)) {
    return SETTINGS_RETURN_PATHS[from as SettingsFrom];
  }
  return "/me/";
}
