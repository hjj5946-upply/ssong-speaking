import { GUEST_STEPS, firstMissingStep, hasGuestProgress, type GuestState, type GuestStep } from "@/lib/guest/state";

// 게스트 온보딩 경로 (/start/ 계열). 기존 /onboarding/(닉네임 가입)과 겹치지 않는다.
export const GUEST_ROUTES = {
  lang: "/start/",
  purpose: "/start/purpose/",
  level: "/start/level/",
  test: "/start/test/",
  taste: "/start/taste/",
  done: "/start/done/",
} as const;

// 랜딩 [시작하기] 다음 화면: 카카오로 시작 / 게스트로 먼저 해 보기 선택
export const WELCOME_ROUTE = "/welcome/";

export const STEP_ROUTE: Record<GuestStep, string> = {
  lang: GUEST_ROUTES.lang,
  purpose: GUEST_ROUTES.purpose,
  level: GUEST_ROUTES.level,
  taste: GUEST_ROUTES.taste,
};

export const STEP_COUNT = GUEST_STEPS.length;

export function stepNumber(step: GuestStep): number {
  return GUEST_STEPS.indexOf(step) + 1;
}

// 랜딩의 [시작하기]: 처음이면 언어 선택, 하던 중이면 이어서
export function resumeRoute(state: GuestState): string {
  if (!hasGuestProgress(state)) return GUEST_ROUTES.lang;
  return STEP_ROUTE[firstMissingStep(state)];
}
