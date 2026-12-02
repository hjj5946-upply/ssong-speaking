"use client";

import Image from "next/image";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BrandLogo } from "@/components/BrandLogo";
import { BoltIcon, MicIcon, RepeatIcon, UserIcon } from "@/components/Icons";
import { useAuth, type AuthState } from "./AuthProvider";
import { WELCOME_ROUTE } from "@/features/guest/routes";
import { InAppBanner } from "@/features/inapp/InAppNotice";
import { BASE_PATH } from "@/lib/basePath";

const FEATURES = [
  { icon: <UserIcon />, title: "친구와 함께", body: "서로의 학습을 보며 응원하고, 같이 꾸준히 이어 가요" },
  { icon: <RepeatIcon />, title: "틀린 단어 자동 복습", body: "헷갈린 단어는 잊을 때쯤 다시 나와요" },
  { icon: <MicIcon />, title: "따라 말하기", body: "듣고, 소리 내어 따라 하며 입에 붙여요" },
];

const STEPS = [
  { title: "나에게 맞추기", body: "배울 언어와 목적, 지금 수준을 골라요" },
  { title: "맛보기 퀴즈", body: "가입 없이 단어 몇 개로 먼저 해 봐요" },
  { title: "매일 조금씩", body: "로그인하면 기록이 쌓이고 친구와 함께할 수 있어요" },
];

// 히어로의 [시작하기]가 데려갈 곳.
// - 로그인 + 가입 완료: 홈, 가입 전: 닉네임 화면
// - 그 외(비로그인·확인 중): 카카오/게스트 선택 화면. 로그인 상태가 늦게 확인돼도 그 화면이 홈으로 보낸다.
function startHref(state: AuthState): string {
  if (state.status === "signedIn") return state.profile.status === "none" ? "/onboarding/" : "/home/";
  return WELCOME_ROUTE;
}

// 메인(랜딩). 로그인 여부와 관계없이 항상 소개 화면을 먼저 보여 주고, [시작하기]를 눌러야 서비스로 들어간다.
export function Landing() {
  const { state } = useAuth();
  const href = startHref(state);

  return (
    <div className="landing">
      <InAppBanner />
      <header className="landing-top">
        <span className="brand-mark">
          <BrandLogo height={32} />
          쏭스피킹
        </span>
        <div className="theme-compact">
          <ThemeToggle />
        </div>
      </header>

      <main>
        <section className="landing-hero" aria-labelledby="hero-title">
          <HeroMark />

          <div className="landing-hero-text">
            <span className="chip chip-info landing-eyebrow">
              <BoltIcon width={14} height={14} />
              하루 몇 분이면 충분해요
            </span>
            <h1 id="hero-title">
              친구와 함께
              <br />
              입으로 익히는 영어
            </h1>
            <p className="landing-lead">단어를 외우고, 소리 내어 말하고, 잊을 때쯤 다시 만나요. 혼자보다 같이 하면 더 오래가요.</p>

            <div className="landing-cta">
              <Link href={href} className="btn btn-brand btn-block btn-lg">
                시작하기
              </Link>
            </div>
          </div>
        </section>

        <section className="landing-section" aria-labelledby="features-title">
          <h2 id="features-title">쏭스피킹은 이렇게 달라요</h2>
          <ul className="feature-list">
            {FEATURES.map((feature) => (
              <li key={feature.title} className="card feature">
                <span className="feature-icon">{feature.icon}</span>
                <div>
                  <h3>{feature.title}</h3>
                  <p className="muted">{feature.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="landing-section" aria-labelledby="steps-title">
          <h2 id="steps-title">이렇게 시작해요</h2>
          <ol className="step-list">
            {STEPS.map((step, index) => (
              <li key={step.title} className="card step-item">
                <span className="step-num" aria-hidden="true">
                  {index + 1}
                </span>
                <div>
                  <h3>{step.title}</h3>
                  <p className="muted">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="landing-band" aria-labelledby="band-title">
          <h2 id="band-title">오늘 첫 단어, 지금 바로 만나 볼까요?</h2>
          <Link href={href} className="btn btn-brand btn-lg landing-band-btn">
            시작하기
          </Link>
        </section>
      </main>

      <footer className="landing-footer">
        <nav className="legal-links" aria-label="약관">
          <Link href="/legal/terms/" className="small">
            이용약관
          </Link>
          <span className="legal-links-sep" aria-hidden="true">
            ·
          </span>
          <Link href="/legal/privacy/" className="small">
            개인정보 처리방침
          </Link>
        </nav>
        <p className="small muted">© 2026 쏭스피킹</p>
      </footer>
    </div>
  );
}

// 히어로 왼쪽(모바일에서는 위)의 캐릭터. 떠오르듯 위아래로 움직인다.
// 원본 public/images/character_image.png(392KB, 투명 여백 포함)를 여백을 잘라 WebP 로 줄인 파일을 쓴다 (npm run icons 로 생성).
// 움직임은 prefers-reduced-motion 에서 전역 규칙이 모두 끈다.
const HERO_CHARACTER = { file: "character_image.webp", width: 598, height: 900 };

function HeroMark() {
  return (
    <div className="hero-mark">
      <span className="hero-mark-float">
        <Image
          src={`${BASE_PATH}/images/${HERO_CHARACTER.file}`}
          alt="쏭스피킹 캐릭터 병아리"
          width={HERO_CHARACTER.width}
          height={HERO_CHARACTER.height}
          priority
        />
      </span>
    </div>
  );
}
