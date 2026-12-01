import { getSupabase } from "@/lib/supabase/client";
import {
  isSaveSettingsResult,
  parseSettingsRow,
  type SaveSettingsResult,
  type UserSettings,
} from "@/lib/settings/settings";

export type FetchSettingsResult = { ok: true; settings: UserSettings | null } | { ok: false };

// 본인 설정 행 조회 (RLS 로 본인 행만 보인다). 없으면 settings: null
export async function fetchUserSettings(userId: string): Promise<FetchSettingsResult> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false };
  const { data, error } = await supabase
    .from("ssong_user_settings")
    .select("lang, purpose, level")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.warn("설정 조회 실패", error.message);
    return { ok: false };
  }
  return { ok: true, settings: data ? parseSettingsRow(data) : null };
}

// 저장은 DB 함수로만 (값 검증·upsert 는 서버에서). 테이블 직접 쓰기 권한은 없다.
export async function saveUserSettings(settings: UserSettings): Promise<SaveSettingsResult | "error"> {
  const supabase = getSupabase();
  if (!supabase) return "error";
  const { data, error } = await supabase.rpc("ssong_save_settings", {
    p_lang: settings.lang,
    p_purpose: settings.purpose,
    p_level: settings.level,
  });
  if (error || !isSaveSettingsResult(data)) {
    console.warn("설정 저장 실패", error?.message ?? data);
    return "error";
  }
  return data;
}
