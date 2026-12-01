"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth, type AuthState } from "./AuthProvider";

export type AppRoute = "/" | "/onboarding/" | "/home/";

// 인증 상태별로 있어야 할 화면. null 이면 아직 판단할 수 없음(로딩), "error" 는 프로필 조회 실패.
export function routeForAuth(state: AuthState): AppRoute | "error" | null {
  switch (state.status) {
    case "misconfigured":
    case "signedOut":
      return "/";
    case "loading":
      return null;
    case "signedIn":
      switch (state.profile.status) {
        case "loading":
          return null;
        case "error":
          return "error";
        case "none":
          return "/onboarding/";
        case "ready":
          return "/home/";
      }
  }
}

export type GateResult = {
  state: AuthState;
  // 이 화면을 그려도 되는가 (true 가 아니면 로딩 또는 다른 화면으로 이동 중)
  allowed: boolean;
  // 프로필 조회 실패 (테이블 미적용, 네트워크 등)
  profileError: boolean;
};

// 현재 화면(current)이 인증 상태에 맞지 않으면 맞는 화면으로 보낸다.
// current 가 null 이면(예: /auth/callback/) 판단이 끝나는 즉시 맞는 화면으로 보낸다.
export function useAuthGate(current: AppRoute | null, options: { paused?: boolean } = {}): GateResult {
  const { state } = useAuth();
  const router = useRouter();
  const target = routeForAuth(state);
  const paused = options.paused ?? false;

  useEffect(() => {
    if (paused) return;
    if (target === null || target === "error") return;
    if (target !== current) router.replace(target);
  }, [paused, target, current, router]);

  return { state, allowed: target === current, profileError: target === "error" };
}

// 보호 페이지용(/home/ 및 이후 학습 화면들): 로그인 + 가입 완료가 아니면 랜딩/온보딩으로 보낸다.
export function useRequireAuth(): GateResult {
  const { state } = useAuth();
  const router = useRouter();
  const target = routeForAuth(state);

  useEffect(() => {
    if (target === "/" || target === "/onboarding/") router.replace(target);
  }, [target, router]);

  // routeForAuth 가 "/home/" 이면 로그인 + 가입 완료 상태다
  return { state, allowed: target === "/home/", profileError: target === "error" };
}
