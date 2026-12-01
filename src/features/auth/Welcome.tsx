"use client";

import Link from "next/link";
import { BackIcon } from "@/components/Icons";
import { supabaseConfigHint } from "@/lib/supabase/client";
import { resumeRoute } from "@/features/guest/routes";
import { useGuestGate } from "@/features/guest/useGuestGate";
import { hasGuestProgress } from "@/lib/guest/state";
import { useAuth } from "./AuthProvider";
import { KakaoLoginButton, LoadingScreen } from "./components";

// 랜딩 [시작하기] 다음 화면: 카카오로 시작할지, 가입 없이(게스트) 먼저 해 볼지 고른다.
// 로그인 상태면 useGuestGate 가 홈(가입 전이면 닉네임 화면)으로 보낸다.
export function Welcome() {
  const { state } = useAuth();
  const gate = useGuestGate(null);
  if (!gate.ready) return <LoadingScreen />;

  const misconfigured = state.status === "misconfigured";
  const resuming = hasGuestProgress(gate.guest);

  return (
    <main className="container step">
      <header className="step-header">
        <Link href="/" className="icon-btn" aria-label="뒤로 가기">
          <BackIcon />
        </Link>
      </header>

      <div className="stack">
        <h1>어떻게 시작할까요?</h1>
        <p className="muted">언제든 바꿀 수 있어요. 가입 없이 먼저 해 봐도 괜찮아요.</p>
      </div>

      <div className="step-body">
        <section className="card welcome-option" aria-labelledby="welcome-kakao">
          <h2 id="welcome-kakao">카카오로 시작하기</h2>
          <p className="muted">학습 기록이 저장되고, 친구와 함께 꾸준히 할 수 있어요.</p>
          {misconfigured ? (
            <p role="alert" className="notice notice-error">
              로그인 설정이 아직 준비되지 않았어요.
              {process.env.NODE_ENV === "development" ? (
                <>
                  <br />
                  <span className="small">{supabaseConfigHint}</span>
                </>
              ) : null}
            </p>
          ) : null}
          <KakaoLoginButton label="카카오로 시작하기" disabled={misconfigured} />
        </section>

        <section className="card welcome-option" aria-labelledby="welcome-guest">
          <h2 id="welcome-guest">가입 없이 먼저 해 보기</h2>
          <p className="muted">
            {resuming
              ? "하던 곳부터 이어서 해요. 나중에 가입하면 고른 내용이 그대로 옮겨져요."
              : "언어와 수준을 고르고 맛보기 퀴즈를 풀어 봐요. 나중에 가입하면 고른 내용이 그대로 옮겨져요."}
          </p>
          <Link href={resumeRoute(gate.guest)} className="btn btn-block btn-lg">
            {resuming ? "게스트로 이어서 하기" : "게스트로 시작하기"}
          </Link>
        </section>
      </div>
    </main>
  );
}
