import { getSupabase } from "@/lib/supabase/client";
import {
  parseAddFriend,
  parseFriendCode,
  parseRanking,
  parseRemoveFriend,
  type AddFriendResult,
  type FriendCodeResult,
  type RankingResult,
  type RemoveFriendResult,
} from "@/lib/gamification/gamification";

// 랭킹·친구는 모두 서버 RPC 로만. 집계·검증·실패 횟수 제한은 서버가 한다.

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

export function fetchWeeklyRanking(): Promise<RankingResult | "error"> {
  return callRpc("ssong_get_weekly_ranking", parseRanking);
}

export function fetchFriendCode(): Promise<FriendCodeResult | "error"> {
  return callRpc("ssong_get_friend_code", parseFriendCode);
}

export function addFriend(code: string): Promise<AddFriendResult | "error"> {
  return callRpc("ssong_add_friend", parseAddFriend, { p_code: code });
}

// 삭제는 닉네임으로 지정한다(서버에서 내 친구인지 확인하고 양쪽 행을 함께 지운다).
export function removeFriend(nickname: string): Promise<RemoveFriendResult | "error"> {
  return callRpc("ssong_remove_friend", parseRemoveFriend, { p_nickname: nickname });
}
