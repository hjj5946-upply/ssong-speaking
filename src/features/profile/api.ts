import { getSupabase } from "@/lib/supabase/client";
import {
  parseChangeNickname,
  parseSetAvatar,
  type ChangeNicknameResult,
  type SetAvatarResult,
} from "@/lib/profile/profile";

// 닉네임 변경·아바타 저장은 모두 서버 RPC 로만. 규칙 검증·쿨다운·허용 목록은 서버가 판단한다.
// 프로필 테이블에 직접 쓰지 않는다(쓰기 권한·정책이 없다).

async function callRpc<T>(name: string, parse: (raw: unknown) => T | null, args?: Record<string, unknown>) {
  const supabase = getSupabase();
  if (!supabase) return "error" as const;
  const { data, error } = await supabase.rpc(name, args);
  const parsed = error ? null : parse(data);
  if (!parsed) {
    console.warn(`${name} 실패`, error?.message ?? data);
    return "error" as const;
  }
  return parsed;
}

export function changeNickname(nickname: string): Promise<ChangeNicknameResult | "error"> {
  return callRpc("ssong_change_nickname", parseChangeNickname, { p_nickname: nickname });
}

export function setAvatar(key: string): Promise<SetAvatarResult | "error"> {
  return callRpc("ssong_set_avatar", parseSetAvatar, { p_key: key });
}
