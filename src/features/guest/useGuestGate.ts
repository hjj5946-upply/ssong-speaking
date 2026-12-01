"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { canEnterStep, firstMissingStep, type GuestState, type GuestStep } from "@/lib/guest/state";
import { useAuth } from "@/features/auth/AuthProvider";
import { routeForAuth } from "@/features/auth/useAuthGate";
import { STEP_ROUTE } from "./routes";
import { useGuestState } from "./storage";

export type GuestGate = { ready: false; guest: null } | { ready: true; guest: GuestState };

// 게스트 온보딩 화면 공통 가드.
// - 로그인 상태면 /home/(가입 전이면 /onboarding/)으로 보낸다.
// - 앞 단계를 고르지 않았으면 그 단계로 보낸다. (step 이 null 이면 단계 검사 없음)
// 서버 요청은 하지 않는다: 비로그인 판단은 브라우저에 저장된 세션 유무로 끝난다.
export function useGuestGate(step: GuestStep | null): GuestGate {
  const { state } = useAuth();
  const router = useRouter();
  const guest = useGuestState();

  let redirect: string | null = null;
  if (state.status === "signedIn") {
    const target = routeForAuth(state);
    if (target === "/onboarding/") redirect = target;
    else if (target !== null) redirect = "/home/"; // 프로필 조회 오류도 홈에서 안내한다
  } else if (guest && step && !canEnterStep(guest, step)) {
    redirect = STEP_ROUTE[firstMissingStep(guest)];
  }

  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);

  const authResolved = state.status === "signedOut" || state.status === "misconfigured";
  if (!authResolved || !guest || redirect) return { ready: false, guest: null };
  return { ready: true, guest };
}
