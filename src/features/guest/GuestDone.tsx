"use client";

import Link from "next/link";
import { useAuth } from "@/features/auth/AuthProvider";
import { KakaoLoginButton, LoadingScreen } from "@/features/auth/components";
import { langLabel, levelLabel, purposeLabel } from "@/lib/onboarding/options";
import { useGuestGate } from "./useGuestGate";

// [나중에 할게요] 종료 화면. 고른 값은 이 브라우저에 남아 있어 나중에 로그인하면 이어진다.
export function GuestDone() {
  const gate = useGuestGate(null);
  const { state } = useAuth();
  if (!gate.ready) return <LoadingScreen />;
  const { lang, purpose, level } = gate.guest;
  const misconfigured = state.status === "misconfigured";

  return (
    <main className="container center-screen">
      <h1>오늘은 여기까지!</h1>
      <p className="muted">
        고른 내용은 이 기기에 남겨 둘게요. 언제든 돌아와 카카오로 계속하면 이어서 배울 수 있어요.
      </p>
      {lang && purpose && level !== null ? (
        <p className="row summary-chips" aria-label="고른 내용">
          <span className="chip chip-info">{langLabel(lang)}</span>
          <span className="chip chip-info">{purposeLabel(purpose)}</span>
          <span className="chip chip-info">{levelLabel(level)}</span>
        </p>
      ) : null}
      <KakaoLoginButton label="카카오로 계속하기" disabled={misconfigured} />
      <Link href="/" className="btn btn-block btn-lg">
        처음 화면으로
      </Link>
    </main>
  );
}
