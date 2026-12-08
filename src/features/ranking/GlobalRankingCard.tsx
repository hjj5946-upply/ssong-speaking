"use client";

import { useCallback, useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { BadgeIcon } from "@/components/BadgeIcon";
import { BoltIcon, FlameIcon, TrophyIcon } from "@/components/Icons";
import { useApp } from "@/features/app/AppShell";
import {
  RANKING_HIDDEN_NOTICE,
  globalRankingFootnote,
  globalRankingView,
  weekRangeLabel,
  type GlobalRanking,
  type GlobalRankingResult,
} from "@/lib/gamification/gamification";
import { featuredBadgeLabel, type BadgeKey } from "@/lib/badges/badges";
import { type AvatarKey } from "@/lib/profile/profile";
import { fetchGlobalRanking, setRankingPublic } from "./api";

// 전체 랭킹 탭: 이번 주 XP 상위 50명 + 내 순위.
// 대상 선정(공개 여부)·순위·동점 규칙은 모두 서버(ssong_get_global_ranking)가 정한다.
// 친구 추가·삭제는 이 탭에 두지 않는다(친구 탭에만 있다).

type Row = {
  rank: number;
  nickname: string;
  avatarKey: AvatarKey;
  weeklyXp: number;
  streak: number;
  isMe: boolean;
  badgeKey: BadgeKey | null;
};

function RankingRow({ row }: { row: Row }) {
  return (
    <li className={`ranking-row${row.isMe ? " is-me" : ""}`}>
      <span className="ranking-rank">
        {row.rank === 1 ? <TrophyIcon className="ranking-trophy" /> : null}
        {row.rank}위
      </span>
      <span className="ranking-name">
        <Avatar avatarKey={row.avatarKey} size="sm" title={`${row.nickname} 아바타`} />
        <span className="ranking-nickname">{row.nickname}</span>
        {row.badgeKey ? (
          <BadgeIcon badgeKey={row.badgeKey} size="xs" title={featuredBadgeLabel(row.badgeKey)} />
        ) : null}
        {row.isMe ? <span className="chip chip-info">나</span> : null}
      </span>
      <span className="ranking-stats">
        <span className="ranking-xp">
          <BoltIcon className="xp-icon" />
          <strong>{row.weeklyXp}</strong> XP
        </span>
        <span className="ranking-streak">
          <FlameIcon className="streak-icon" />
          <span className="sr-only">연속 출석 </span>
          {row.streak}일
        </span>
      </span>
    </li>
  );
}

/** 전체 랭킹을 읽는다. reload 로 다시 읽는다 (공개로 바꾼 뒤 등) */
function useGlobalRanking() {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<{ round: number; result: GlobalRankingResult | "error" } | null>(null);
  const reload = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    fetchGlobalRanking().then((result) => {
      if (alive) setLoaded({ round, result });
    });
    return () => {
      alive = false;
    };
  }, [round]);

  return { result: loaded?.result ?? null, reload };
}

export function GlobalRankingCard() {
  const { profile } = useApp();
  const { result, reload } = useGlobalRanking();

  if (result === null) {
    return (
      <section className="card" aria-labelledby="global-title">
        <h2 id="global-title">전체 순위</h2>
        <p className="muted">순위를 불러오는 중…</p>
      </section>
    );
  }

  if (result === "error" || result.status !== "ok") {
    const text =
      result === "error"
        ? "전체 순위를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요."
        : result.status === "not_registered"
          ? "가입을 먼저 마쳐 주세요."
          : "로그인이 풀렸어요. 다시 로그인해 주세요.";
    return (
      <section className="card" aria-labelledby="global-title">
        <h2 id="global-title">전체 순위</h2>
        <p role="alert" className="notice notice-error">
          {text}
        </p>
        <button type="button" className="btn btn-block" onClick={reload}>
          다시 시도
        </button>
      </section>
    );
  }

  return <GlobalRankingBody ranking={result.ranking} fallbackNickname={profile.nickname} onChanged={reload} />;
}

function GlobalRankingBody({
  ranking,
  fallbackNickname,
  onChanged,
}: {
  ranking: GlobalRanking;
  fallbackNickname: string;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const view = globalRankingView(ranking, fallbackNickname);

  const onShow = async () => {
    setBusy(true);
    setFailed(false);
    const result = await setRankingPublic(true);
    setBusy(false);
    if (result === "error" || result.status !== "ok") {
      setFailed(true);
      return;
    }
    onChanged();
  };

  return (
    <section className="card" aria-labelledby="global-title">
      <div className="stack-tight">
        <h2 id="global-title">전체 순위</h2>
        <p className="muted small">{weekRangeLabel(ranking.weekStart)} · 레벨과 상관없이 이번 주 XP로 겨뤄요</p>
      </div>

      {view.hidden ? (
        <div className="notice notice-info stack-tight">
          <p>{RANKING_HIDDEN_NOTICE}</p>
          <button type="button" className="btn" disabled={busy} onClick={() => void onShow()}>
            {busy ? "바꾸는 중…" : "공개하기"}
          </button>
          {failed ? (
            <p role="alert" className="small">
              바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.
            </p>
          ) : null}
        </div>
      ) : null}

      {view.empty ? (
        <p className="muted">이번 주에는 아직 순위에 오른 사람이 없어요. 한 세트만 해도 1위가 돼요!</p>
      ) : (
        <ol className="ranking-list">
          {view.entries.map((entry) => (
            <RankingRow key={`${entry.rank}-${entry.nickname}`} row={entry} />
          ))}
        </ol>
      )}

      {view.myRow ? (
        <div className="ranking-mine">
          <p className="muted small">내 순위</p>
          <ol className="ranking-list">
            <RankingRow row={{ ...view.myRow, isMe: true }} />
          </ol>
        </div>
      ) : null}

      {view.noXp ? <p className="notice notice-info">이번 주 아직 XP가 없어요. 한 세트를 하면 순위에 올라요.</p> : null}

      <p className="muted small">{globalRankingFootnote(ranking)}</p>
    </section>
  );
}
