"use client";

import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { MicIcon, RepeatIcon, TrophyIcon } from "@/components/Icons";
import { supabaseConfigHint } from "@/lib/supabase/client";
import { KakaoLoginButton, LoadingScreen, ProfileErrorScreen } from "./components";
import { useAuthGate } from "./useAuthGate";

const FEATURES = [
  { icon: <TrophyIcon />, title: "친구 랭킹", body: "이번 주 누가 더 열심히 했는지 친구와 겨뤄요" },
  { icon: <RepeatIcon />, title: "틀린 단어 자동 복습", body: "헷갈린 단어는 잊을 때쯤 다시 나와요" },
  { icon: <MicIcon />, title: "따라 말하기", body: "듣고, 소리 내어 따라 하며 입에 붙여요" },
];

export function Landing() {
  const { state, allowed, profileError } = useAuthGate("/");

  if (profileError) return <ProfileErrorScreen />;
  if (!allowed) return <LoadingScreen />;

  const misconfigured = state.status === "misconfigured";

  return (
    <main className="container landing">
      <header className="row row-between landing-top">
        <span className="brand-mark">쏭스피킹</span>
        <div className="theme-compact">
          <ThemeToggle />
        </div>
      </header>

      <section className="landing-hero">
        <h1>
          친구와 겨루며
          <br />
          입으로 익히는 영어
        </h1>
        <p className="muted">하루 몇 분, 단어를 외우고 소리 내어 말해 보세요.</p>
      </section>

      <ul className="feature-list">
        {FEATURES.map((feature) => (
          <li key={feature.title} className="card feature">
            <span className="feature-icon">{feature.icon}</span>
            <div>
              <h2>{feature.title}</h2>
              <p className="muted">{feature.body}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="landing-cta stack">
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
        <KakaoLoginButton disabled={misconfigured} />
      </div>

      <footer className="center">
        <Link href="/lab/speech/" className="small">
          음성 실험실
        </Link>
      </footer>
    </main>
  );
}
