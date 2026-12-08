"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { OptionCard } from "@/components/OptionCard";
import { useAuth } from "@/features/auth/AuthProvider";
import { DashboardError, ReviewCard, SentenceReviewCard } from "@/features/dashboard/DashboardCards";
import { useDashboard } from "@/features/dashboard/api";
import { FlagIcon } from "@/features/guest/Flags";
import { saveUserSettings } from "@/features/settings/api";
import {
  LANG_OPTIONS,
  LEVEL_OPTIONS,
  PURPOSE_OPTIONS,
  levelLabel,
  type LangId,
  type Level,
  type PurposeId,
} from "@/lib/onboarding/options";
import { AvatarCard, NicknameCard, ProfileHead, RankingPublicCard } from "@/features/profile/ProfileCards";
import { BadgeCollectionCard } from "@/features/badges/BadgeCollectionCard";
import { settingsReturnPath, type SaveSettingsResult } from "@/lib/settings/settings";
import { SpeakingCard } from "@/features/speaking/SpeakingCard";
import { BuildCard } from "@/features/build/BuildCard";
import { SentenceQuizCard } from "@/features/sentence-quiz/SentenceQuizCard";
import { SpellingCard } from "@/features/spelling/SpellingCard";
import { SettingsSummaryCard, TodayCard } from "./Home";
import { useApp } from "./AppShell";
import { setSoundEnabled, useSoundEnabled, useSoundUnavailable } from "./sound";

// 학습 탭: 카드 5개 — 단어 학습(오늘 학습 수는 서버 집계) / 철자 쓰기 / 문장 퀴즈 / 말하기 연습 / 문장 만들기
export function LearnTab() {
  const { user } = useApp();
  const state = useDashboard(user.id);
  return (
    <main className="container">
      <h1>학습</h1>
      <DashboardError state={state} />
      <TodayCard title="단어 학습" from="learn" today={state.status === "ready" ? state.dashboard.todayWords : null} />
      <SpellingCard />
      <SentenceQuizCard />
      <SpeakingCard />
      <BuildCard />
    </main>
  );
}

type ReviewScope = "words" | "sentences";

const REVIEW_SCOPES = [
  ["words", "단어"],
  ["sentences", "문장"],
] as const;

// 복습 탭: 상단 [단어 | 문장] 전환. 기본은 단어. 각 쪽은 오늘 복습할 수 + [복습 시작] (0개면 학습 안내)
export function ReviewTab() {
  const { user } = useApp();
  const state = useDashboard(user.id);
  const [scope, setScope] = useState<ReviewScope>("words");
  const dashboard = state.status === "ready" ? state.dashboard : null;
  return (
    <main className="container">
      <h1>복습</h1>
      <div className="ranking-scope" role="tablist" aria-label="복습 종류">
        {REVIEW_SCOPES.map(([value, label]) => {
          const due = dashboard ? (value === "words" ? dashboard.reviewDue : dashboard.reviewDueSentences) : null;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              id={`review-scope-${value}`}
              aria-selected={scope === value}
              aria-controls={`review-panel-${value}`}
              className={`ranking-scope-btn${scope === value ? " is-on" : ""}`}
              onClick={() => setScope(value)}
            >
              {label}
              {due !== null && due > 0 ? ` ${due}` : ""}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`review-panel-${scope}`} aria-labelledby={`review-scope-${scope}`} className="ranking-panel">
        <DashboardError state={state} />
        {scope === "words" ? (
          <ReviewCard due={dashboard ? dashboard.reviewDue : null} />
        ) : (
          <SentenceReviewCard due={dashboard ? dashboard.reviewDueSentences : null} />
        )}
        <section className="card" aria-labelledby="review-how-title">
          <h2 id="review-how-title">복습은 이렇게 돌아가요</h2>
          <p className="muted">
            {scope === "words" ? "맞힌 단어는" : "맞힌 문장은"} 1일, 3일, 7일, 14일, 30일로 점점 간격을 늘려 다시
            나와요. {scope === "words" ? "틀린 단어는" : "틀린 문장은"} 다음 복습 세트에 바로 다시 나와요.
          </p>
          {scope === "sentences" ? (
            <p className="muted small">문장 복습 XP는 문장 퀴즈 XP와 합쳐서 하루 300 XP까지 받을 수 있어요.</p>
          ) : null}
        </section>
      </div>
    </main>
  );
}

// 내 정보: 아바타·닉네임, 내 배지(M10-B), 닉네임 변경, 아바타 바꾸기, 학습 설정, 효과음, 테마, 로그아웃
export function MePage() {
  const { signOut } = useAuth();
  const soundOn = useSoundEnabled();
  const soundUnavailable = useSoundUnavailable();
  return (
    <main className="container">
      <header className="stack">
        <h1>내 정보</h1>
        <ProfileHead />
      </header>

      <BadgeCollectionCard />
      <NicknameCard />
      <AvatarCard />
      <RankingPublicCard />
      <SettingsSummaryCard />

      <section className="card" aria-labelledby="prefs-title">
        <h2 id="prefs-title">환경설정</h2>
        <div className="pref-row">
          <span id="sound-label">정답·오답 효과음</span>
          <button
            type="button"
            role="switch"
            aria-checked={soundOn}
            aria-labelledby="sound-label"
            className="switch"
            onClick={() => setSoundEnabled(!soundOn)}
          >
            <span className="switch-text">{soundOn ? "켬" : "끔"}</span>
          </button>
        </div>
        {soundUnavailable ? <p className="muted small">이 브라우저에서는 효과음이 안 날 수 있어요.</p> : null}
        <div className="stack">
          <span>테마</span>
          <ThemeToggle />
        </div>
      </section>

      <button type="button" className="btn btn-block" onClick={() => void signOut()}>
        로그아웃
      </button>

      <footer className="center muted small">폰트: 메이플스토리 (NEXON)</footer>
    </main>
  );
}

const SAVE_ERROR: Record<Exclude<SaveSettingsResult, "ok">, string> = {
  not_authenticated: "로그인이 풀렸어요. 다시 로그인해 주세요.",
  not_registered: "가입을 먼저 마쳐 주세요.",
  invalid_lang: "선택할 수 없는 언어예요.",
  invalid_purpose: "학습 목적을 다시 골라 주세요.",
  invalid_level: "수준을 다시 골라 주세요.",
};

// 학습 설정 바꾸기 (첫 설정도 같은 화면)
export function SettingsPage() {
  const { settings, reloadSettings } = useApp();
  const router = useRouter();
  const current = settings?.status === "ready" ? settings.settings : null;
  const firstTime = current === null;
  const [lang, setLang] = useState<LangId>(current?.lang ?? "en");
  const [purpose, setPurpose] = useState<PurposeId | null>(current?.purpose ?? null);
  const [level, setLevel] = useState<Level | null>(current?.level ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!purpose || level === null) return;
    setSaving(true);
    setError(null);
    const result = await saveUserSettings({ lang, purpose, level });
    if (result !== "ok") {
      setSaving(false);
      setError(result === "error" ? "저장하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요." : SAVE_ERROR[result]);
      return;
    }
    await reloadSettings();
    // 학습 화면에서 왔으면(?from=learn) 학습 탭으로, 그 외는 기존대로. 허용 경로만 쓴다
    router.push(settingsReturnPath(window.location.search, firstTime));
  };

  return (
    <main className="container step">
      <header className="stack">
        <h1>{firstTime ? "무엇을 배울지 정해 주세요" : "학습 설정"}</h1>
        <p className="muted">
          {firstTime
            ? "고른 내용에 맞춰 오늘의 단어를 골라 드려요."
            : "바꾸면 다음 학습부터 새 설정에 맞는 단어가 나와요."}
        </p>
      </header>

      <section className="stack" aria-labelledby="set-lang">
        <h2 id="set-lang">배울 언어</h2>
        <div className="option-list" role="radiogroup" aria-labelledby="set-lang">
          {LANG_OPTIONS.map((option) => (
            <OptionCard
              key={option.id}
              selected={lang === option.id}
              disabled={!option.available}
              onSelect={() => setLang(option.id)}
            >
              <FlagIcon lang={option.id} size={32} />
              <span className="option-card-text">
                <span className="option-card-title" lang={option.id}>
                  {option.nativeName}
                </span>
              </span>
              {option.available ? null : <span className="chip chip-muted">준비 중</span>}
            </OptionCard>
          ))}
        </div>
      </section>

      <section className="stack" aria-labelledby="set-purpose">
        <h2 id="set-purpose">학습 목적</h2>
        <div className="option-list" role="radiogroup" aria-labelledby="set-purpose">
          {PURPOSE_OPTIONS.map((option) => (
            <OptionCard key={option.id} selected={purpose === option.id} onSelect={() => setPurpose(option.id)}>
              <span className="option-card-text">
                <span className="option-card-title">{option.title}</span>
                <span className="muted small">{option.body}</span>
              </span>
            </OptionCard>
          ))}
        </div>
      </section>

      <section className="stack" aria-labelledby="set-level">
        <h2 id="set-level">수준</h2>
        <div className="option-list" role="radiogroup" aria-labelledby="set-level">
          {LEVEL_OPTIONS.map((option) => (
            <OptionCard key={option.level} selected={level === option.level} onSelect={() => setLevel(option.level)}>
              <span className="level-badge">{levelLabel(option.level)}</span>
              <span className="option-card-text">
                <span className="option-card-title">{option.body}</span>
              </span>
            </OptionCard>
          ))}
        </div>
      </section>

      <div className="step-footer stack">
        {error ? (
          <p role="alert" className="notice notice-error">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className="btn btn-brand btn-block btn-lg"
          disabled={!purpose || level === null || saving}
          onClick={() => void save()}
        >
          {saving ? "저장하는 중…" : "저장"}
        </button>
        {firstTime ? null : (
          <button type="button" className="btn btn-block btn-lg" onClick={() => router.back()}>
            취소
          </button>
        )}
      </div>
    </main>
  );
}
