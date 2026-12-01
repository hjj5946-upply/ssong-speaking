"use client";

import { useEffect, useState } from "react";
import { loadSettingsAndMigrateGuest, type SettingsLoad } from "@/features/guest/migrate";
import { langLabel, levelLabel, LEVEL_OPTIONS, purposeLabel } from "@/lib/onboarding/options";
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

      <SettingsSummary userId={state.user.id} />

      <section className="card placeholder" aria-label="준비 중인 기능">
        <p className="muted">오늘의 학습 · 복습 · 친구 랭킹이 여기에 들어올 예정이에요.</p>
      </section>

      <button type="button" className="btn btn-block" onClick={() => void signOut()}>
        로그아웃
      </button>
    </main>
  );
}

// 서버에 저장된 학습 설정 (게스트 때 고른 값의 이관 확인용)
function SettingsSummary({ userId }: { userId: string }) {
  const [loaded, setLoaded] = useState<{ userId: string; result: SettingsLoad } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    loadSettingsAndMigrateGuest(userId).then((result) => {
      if (alive) setLoaded({ userId, result });
    });
    return () => {
      alive = false;
    };
  }, [userId, attempt]);

  const result = loaded && loaded.userId === userId ? loaded.result : null;

  return (
    <section className="card" aria-label="내 학습 설정" aria-busy={result === null}>
      <h2>내 학습 설정</h2>
      {result === null ? <p className="muted">불러오는 중…</p> : null}
      {result?.status === "error" ? (
        <>
          <p role="alert" className="notice notice-error">
            학습 설정을 불러오지 못했어요.
          </p>
          <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
            다시 시도
          </button>
        </>
      ) : null}
      {result?.status === "ready" && result.settings ? (
        <dl className="kv settings-kv">
          <dt>배울 언어</dt>
          <dd>{langLabel(result.settings.lang)}</dd>
          <dt>학습 목적</dt>
          <dd>{purposeLabel(result.settings.purpose)}</dd>
          <dt>수준</dt>
          <dd>
            {levelLabel(result.settings.level)} ·{" "}
            {LEVEL_OPTIONS.find((o) => o.level === result.settings?.level)?.body}
          </dd>
        </dl>
      ) : null}
      {result?.status === "ready" && !result.settings ? (
        <p className="muted">아직 저장된 학습 설정이 없어요.</p>
      ) : null}
    </section>
  );
}
