"use client";

import { useAuth } from "./AuthProvider";
import { LoadingScreen, ProfileErrorScreen } from "./components";
import { useRequireAuth } from "./useAuthGate";

// 임시 홈. 하단 탭과 학습 기능은 M1 이후 작업에서 채운다.
export function TempHome() {
  const { state, allowed, profileError } = useRequireAuth();
  const { signOut } = useAuth();

  if (profileError) return <ProfileErrorScreen />;
  if (!allowed || state.status !== "signedIn" || state.profile.status !== "ready") {
    return <LoadingScreen />;
  }

  return (
    <main className="container">
      <header className="stack">
        <h1>{state.profile.profile.nickname}님 환영해요</h1>
        <p className="muted">가입이 끝났어요. 학습 기능은 곧 이 자리에 생겨요.</p>
      </header>

      <section className="card placeholder" aria-label="준비 중인 기능">
        <p className="muted">오늘의 학습 · 복습 · 친구 랭킹이 여기에 들어올 예정이에요.</p>
      </section>

      <button type="button" className="btn btn-block" onClick={() => void signOut()}>
        로그아웃
      </button>
    </main>
  );
}
