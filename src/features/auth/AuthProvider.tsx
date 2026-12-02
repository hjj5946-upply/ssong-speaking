"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { BASE_PATH } from "@/lib/basePath";
import { avatarKeyOf, type AvatarKey } from "@/lib/profile/profile";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

export type Profile = {
  nickname: string;
  /** 아바타 (모르는 값이면 기본 아바타) */
  avatarKey: AvatarKey;
  /** 마지막 닉네임 변경 시각 (ISO). null = 아직 바꾼 적 없음 → 첫 변경 즉시 가능 */
  nicknameChangedAt: string | null;
};

// 프로필(가입 완료 여부) 상태. userId 로 어느 사용자의 결과인지 구분한다.
type ProfileResult =
  | { userId: string; status: "none" }
  | { userId: string; status: "ready"; profile: Profile }
  | { userId: string; status: "error" };

export type AuthState =
  | { status: "misconfigured" } // 환경변수 없음
  | { status: "loading" } // 세션 확인 중
  | { status: "signedOut" }
  | { status: "signedIn"; user: User; profile: ProfileState };

export type ProfileState =
  | { status: "loading" }
  | { status: "none" }
  | { status: "ready"; profile: Profile }
  | { status: "error" };

type AuthContextValue = {
  state: AuthState;
  signInWithKakao: () => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  reloadProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

// 세션 상태: undefined = 아직 모름
type SessionUser = User | null | undefined;

async function fetchProfile(userId: string): Promise<ProfileResult> {
  const supabase = getSupabase();
  if (!supabase) return { userId, status: "error" };
  // RLS 로 본인 행만 보인다
  const { data, error } = await supabase
    .from("ssong_profiles")
    .select("nickname, avatar_key, nickname_changed_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { userId, status: "error" };
  if (!data) return { userId, status: "none" };
  // avatar_key / nickname_changed_at 은 M5-B 적용 전 서버에는 없다 → 기본값으로 읽는다
  return {
    userId,
    status: "ready",
    profile: {
      nickname: String(data.nickname),
      avatarKey: avatarKeyOf(data.avatar_key),
      nicknameChangedAt: typeof data.nickname_changed_at === "string" ? data.nickname_changed_at : null,
    },
  };
}

export function callbackUrl(): string {
  return `${window.location.origin}${BASE_PATH}/auth/callback/`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [sessionUser, setSessionUser] = useState<SessionUser>(undefined);
  const [profileResult, setProfileResult] = useState<ProfileResult | null>(null);

  // 로그인 상태 구독. 구독 직후 INITIAL_SESSION 이벤트로 저장된 세션이 전달된다.
  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user ?? null;
      // 토큰 갱신 때마다 객체가 바뀌어도 같은 사용자면 다시 렌더하지 않는다
      setSessionUser((prev) => (prev && next && prev.id === next.id ? prev : next));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = sessionUser?.id ?? null;

  // 로그인한 사용자의 프로필(가입 여부) 조회
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    fetchProfile(userId).then((result) => {
      if (alive) setProfileResult(result);
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  const reloadProfile = useCallback(async () => {
    if (!userId) return;
    setProfileResult(await fetchProfile(userId));
  }, [userId]);

  const signInWithKakao = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase) return { error: "misconfigured" };
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "kakao",
      options: {
        redirectTo: callbackUrl(),
        // 닉네임·프로필 사진 동의항목만 요청한다 (이메일은 요청하지 않음)
        scopes: "profile_nickname profile_image",
      },
    });
    return { error: error ? error.message : null };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase) return;
    await supabase.auth.signOut();
  }, []);

  const state = useMemo<AuthState>(() => {
    if (!isSupabaseConfigured) return { status: "misconfigured" };
    if (sessionUser === undefined) return { status: "loading" };
    if (sessionUser === null) return { status: "signedOut" };
    let profile: ProfileState = { status: "loading" };
    if (profileResult && profileResult.userId === sessionUser.id) {
      profile =
        profileResult.status === "ready"
          ? { status: "ready", profile: profileResult.profile }
          : { status: profileResult.status };
    }
    return { status: "signedIn", user: sessionUser, profile };
  }, [sessionUser, profileResult]);

  const value = useMemo(
    () => ({ state, signInWithKakao, signOut, reloadProfile }),
    [state, signInWithKakao, signOut, reloadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth 는 AuthProvider 안에서만 쓸 수 있어요");
  return value;
}
