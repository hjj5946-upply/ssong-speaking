"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Avatar } from "@/components/Avatar";
import { InAppBanner } from "@/features/inapp/InAppNotice";
import { DashboardError, EffortCard, GrassCard, HomeReviewCard, ProgressCard } from "@/features/dashboard/DashboardCards";
import { useDashboard } from "@/features/dashboard/api";
import { TodayChecklistCard } from "@/features/today/TodayChecklistCard";
import { useTodayProgress } from "@/features/today/api";
import { syncTodayAllOnce } from "@/features/badges/api";
import { StudySettingTag } from "@/features/learn/StudySettingTag";
import { DAILY_NEW_WORDS } from "@/lib/learn/config";
import { LEVEL_OPTIONS, langLabel, levelLabel, purposeLabel } from "@/lib/onboarding/options";
import { settingsHref, type SettingsFrom } from "@/lib/settings/settings";
import { SETTINGS_ROUTE, useApp } from "./AppShell";

// from: 이 카드가 있는 화면. [바꾸기]로 설정을 저장하면 그 화면으로 돌아온다
// today: 오늘(KST) 학습·복습한 단어 수 (서버 집계, null = 읽는 중 또는 실패)
// title: 카드 제목 (학습 탭에서는 "단어 학습")
export function TodayCard({
  from,
  today,
  title = "오늘의 학습",
}: {
  from: SettingsFrom;
  today: number | null;
  title?: string;
}) {
  const { settings } = useApp();
  const current = settings?.status === "ready" ? settings.settings : null;
  return (
    <section className="card today-card" aria-labelledby="today-title">
      <h2 id="today-title">{title}</h2>
      {current ? (
        <div className="row row-between">
          <StudySettingTag level={current.level} purpose={current.purpose} />
          <Link href={settingsHref(SETTINGS_ROUTE, from)} className="text-btn" aria-label="학습 설정 바꾸기">
            바꾸기
          </Link>
        </div>
      ) : null}
      <p className="muted">새 단어 {DAILY_NEW_WORDS}개를 카드로 익히고 퀴즈로 확인해요.</p>
      <p className="today-count" aria-live="polite">
        오늘 학습한 단어 <strong>{today === null ? "…" : today}</strong>개
      </p>
      <Link href="/learn/session/" className="btn btn-brand btn-block btn-lg">
        {today ? "한 세트 더 하기" : "학습 시작"}
      </Link>
    </section>
  );
}

export function SettingsSummaryCard() {
  const { settings, reloadSettings } = useApp();
  return (
    <section className="card" aria-labelledby="settings-title">
      <div className="row row-between">
        <h2 id="settings-title">내 학습 설정</h2>
        <Link href={SETTINGS_ROUTE} className="text-btn">
          바꾸기
        </Link>
      </div>
      {settings?.status === "error" ? (
        <>
          <p role="alert" className="notice notice-error">
            학습 설정을 불러오지 못했어요.
          </p>
          <button type="button" className="btn" onClick={() => void reloadSettings()}>
            다시 시도
          </button>
        </>
      ) : null}
      {settings?.status === "ready" && settings.settings ? (
        <dl className="kv settings-kv">
          <dt>배울 언어</dt>
          <dd>{langLabel(settings.settings.lang)}</dd>
          <dt>학습 목적</dt>
          <dd>{purposeLabel(settings.settings.purpose)}</dd>
          <dt>수준</dt>
          <dd>
            {levelLabel(settings.settings.level)} ·{" "}
            {LEVEL_OPTIONS.find((o) => o.level === settings.settings?.level)?.body}
          </dd>
        </dl>
      ) : null}
    </section>
  );
}

// 홈: 오늘의 학습 체크리스트 → 연속 출석·XP → 단어 학습 → 복습 → 학습 현황(누적·레벨별) → 12주 잔디 → 내 학습 설정
// 대시보드 숫자는 서버 RPC 하나(ssong_get_dashboard)로, 체크리스트는 ssong_get_today_progress 로 읽는다.
// 체크리스트 RPC 가 실패하면(아직 DB 에 없는 경우 포함) 그 카드만 숨고 나머지 홈은 그대로 보인다.
export function Home() {
  const { profile, user, settings } = useApp();
  const state = useDashboard(user.id);
  const today = useTodayProgress(user.id);
  const dashboard = state.status === "ready" ? state.dashboard : null;
  const currentLevel = settings?.status === "ready" ? (settings.settings?.level ?? null) : null;
  const allDone = today.status === "ready" && today.progress.allDone;
  // 오늘의 학습 4/4 이면 배지 동기화(ssong_sync_badges)를 앱 세션당 한 번만 부른다(실패는 조용히 무시)
  useEffect(() => {
    if (allDone) syncTodayAllOnce(user.id);
  }, [allDone, user.id]);
  return (
    <main className="container">
      <InAppBanner />
      <header className="home-greeting">
        <Avatar avatarKey={profile.avatarKey} size="md" />
        <span className="stack-tight">
          <h1>{profile.nickname}님, 반가워요</h1>
          <p className="muted">오늘도 조금씩 해 볼까요?</p>
        </span>
      </header>
      <DashboardError state={state} />
      <TodayChecklistCard state={today} level={currentLevel} />
      {dashboard?.effort ? <EffortCard effort={dashboard.effort} /> : null}
      <TodayCard from="home" title="단어 학습" today={dashboard?.todayWords ?? null} />
      <HomeReviewCard words={dashboard?.reviewDue ?? null} sentences={dashboard?.reviewDueSentences ?? null} />
      {dashboard ? (
        <>
          <ProgressCard dashboard={dashboard} currentLevel={currentLevel} />
          <GrassCard dashboard={dashboard} />
        </>
      ) : null}
      <SettingsSummaryCard />
    </main>
  );
}
