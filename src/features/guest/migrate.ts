import { pendingSettings, type GuestState } from "@/lib/guest/state";
import type { UserSettings } from "@/lib/settings/settings";
import { fetchUserSettings, saveUserSettings } from "@/features/settings/api";
import { clearPendingGuestSettings, readGuestState } from "./storage";

// 게스트 때 고른 언어·목적·수준을 로그인 후 서버로 옮긴다.

function hasGuestSelections(state: GuestState): boolean {
  return state.lang !== null || state.purpose !== null || state.level !== null;
}

// 가입 완료(ssong_register 'ok') 직후 호출. 실패하면 값은 남겨 두고 홈에서 다시 시도한다.
export async function migrateGuestAfterRegister(): Promise<void> {
  const pending = pendingSettings(readGuestState());
  if (!pending) return;
  const result = await saveUserSettings(pending);
  if (result === "ok") clearPendingGuestSettings();
  else console.warn("게스트 설정 이관 실패(홈에서 다시 시도)", result);
}

export type SettingsLoad = { status: "ready"; settings: UserSettings | null } | { status: "error" };

// 홈에서 서버 설정을 읽으면서 이관 대기 값을 정리한다.
// - 서버 설정이 이미 있으면(기존 회원) 덮어쓰지 않고 대기 값만 버린다.
// - 서버 설정이 없고 대기 값이 완전하면 저장한다(가입 직후 이관이 실패한 경우의 재시도).
export async function loadSettingsAndMigrateGuest(userId: string): Promise<SettingsLoad> {
  const first = await fetchUserSettings(userId);
  if (!first.ok) return { status: "error" };

  const guest = readGuestState();
  if (first.settings) {
    if (hasGuestSelections(guest)) clearPendingGuestSettings();
    return { status: "ready", settings: first.settings };
  }

  const pending = pendingSettings(guest);
  if (pending) {
    const result = await saveUserSettings(pending);
    if (result !== "ok") return { status: "ready", settings: null };
    clearPendingGuestSettings();
    const again = await fetchUserSettings(userId);
    return again.ok ? { status: "ready", settings: again.settings } : { status: "error" };
  }

  // 일부만 고른 값은 저장할 수 없으므로 정리만 한다
  if (hasGuestSelections(guest)) clearPendingGuestSettings();
  return { status: "ready", settings: null };
}
