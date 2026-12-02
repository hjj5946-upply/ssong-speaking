"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchTodayCount } from "@/features/learn/api";
import { StudySettingTag } from "@/features/learn/StudySettingTag";
import { DAILY_NEW_WORDS } from "@/lib/learn/config";
import { LEVEL_OPTIONS, langLabel, levelLabel, purposeLabel } from "@/lib/onboarding/options";
import { settingsHref, type SettingsFrom } from "@/lib/settings/settings";
import { SETTINGS_ROUTE, useApp } from "./AppShell";

// 오늘 학습한 단어 수 (null = 읽는 중 또는 실패)
export function useTodayCount(userId: string): number | null {
  const [loaded, setLoaded] = useState<{ userId: string; count: number | null } | null>(null);
  useEffect(() => {
    let alive = true;
    fetchTodayCount(userId).then((count) => {
      if (alive) setLoaded({ userId, count });
    });
    return () => {
      alive = false;
    };
  }, [userId]);
  return loaded && loaded.userId === userId ? loaded.count : null;
}

// from: 이 카드가 있는 화면. [바꾸기]로 설정을 저장하면 그 화면으로 돌아온다
export function TodayCard({ from }: { from: SettingsFrom }) {
  const { user, settings } = useApp();
  const today = useTodayCount(user.id);
  const current = settings?.status === "ready" ? settings.settings : null;
  return (
    <section className="card today-card" aria-labelledby="today-title">
      <h2 id="today-title">오늘의 학습</h2>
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

export function Home() {
  const { profile } = useApp();
  return (
    <main className="container">
      <header className="stack">
        <h1>{profile.nickname}님, 반가워요</h1>
        <p className="muted">오늘도 조금씩 해 볼까요?</p>
      </header>
      <TodayCard from="home" />
      <SettingsSummaryCard />
    </main>
  );
}
