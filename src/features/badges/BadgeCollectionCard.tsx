"use client";

import { useEffect, useRef, useState } from "react";
import { BadgeIcon } from "@/components/BadgeIcon";
import { koreanDateLabel, kstDayNumber } from "@/lib/learn/day";
import {
  BADGE_META,
  badgeName,
  badgeProgressLabel,
  groupBadges,
  setFeaturedMessage,
  type BadgeKey,
  type BadgeState,
  type MyBadges,
} from "@/lib/badges/badges";
import { fetchMyBadges, markBadgesSeen, setFeaturedBadge, syncBadges } from "./api";

// 내 정보 "내 배지": 28개를 카테고리별 격자로. 획득 = 아이콘 + 이름 + 획득일, 미획득 = 점선 아이콘 + 조건 + 진행도.
// 획득한 배지를 누르면 아래에 자세히 보기와 [대표로 설정 / 대표 해제]가 열린다.
// 새 배지에는 글자 "NEW" 를 붙이고(색만으로 구분하지 않는다), 이 카드가 화면에 보이면 서버에 확인 처리를 한다.
// 들어올 때 먼저 동기화(ssong_sync_badges)를 부르므로 기존 사용자도 이미 달성한 배지를 여기서 받는다. 실패해도 목록은 읽는다.

type Message = { ok: boolean; text: string };

function earnedDate(earnedAt: string | null): string {
  if (earnedAt === null) return "";
  const ms = Date.parse(earnedAt);
  return Number.isNaN(ms) ? "" : koreanDateLabel(kstDayNumber(new Date(ms)));
}

/** 격자 한 칸. 획득한 배지만 버튼(누르면 자세히 보기) */
export function BadgeCell({
  state,
  featured,
  selected,
  onSelect,
}: {
  state: BadgeState;
  featured: boolean;
  selected: boolean;
  onSelect: (key: BadgeKey) => void;
}) {
  const meta = BADGE_META[state.key];
  const progress = badgeProgressLabel(state);
  const body = (
    <>
      <BadgeIcon badgeKey={state.key} size="md" locked={!state.earned} decorative />
      <span className="badge-cell-name">{meta.name}</span>
      {state.earned ? (
        <span className="badge-cell-tags">
          {state.isNew ? <span className="chip chip-brand badge-new">NEW</span> : null}
          {featured ? <span className="chip chip-info">대표</span> : null}
          <span className="muted small">획득 · {earnedDate(state.earnedAt)}</span>
        </span>
      ) : (
        <span className="badge-cell-tags">
          <span className="muted small">
            <span className="badge-lock">잠김</span> {meta.condition}
          </span>
          {progress ? <span className="badge-progress">{progress}</span> : null}
        </span>
      )}
    </>
  );
  if (!state.earned) return <li className="badge-cell is-locked">{body}</li>;
  return (
    <li>
      <button
        type="button"
        className={`badge-cell${selected ? " is-selected" : ""}`}
        aria-expanded={selected}
        onClick={() => onSelect(state.key)}
      >
        {body}
      </button>
    </li>
  );
}

/** 표시만 (테스트에서 그려 본다). onToggleFeatured 가 대표 설정·해제를 서버에 보낸다 */
export function BadgeCollectionView({
  data,
  selected,
  onSelect,
  onToggleFeatured,
  busy,
  message,
}: {
  data: MyBadges;
  selected: BadgeKey | null;
  onSelect: (key: BadgeKey) => void;
  onToggleFeatured: (key: BadgeKey) => void;
  busy: boolean;
  message: Message | null;
}) {
  const groups = groupBadges(data.badges);
  return (
    <>
      <p className="muted small">
        {data.featured
          ? `대표 배지: ${badgeName(data.featured)} · 랭킹에서 닉네임 옆에 보여요.`
          : "얻은 배지를 누르면 대표 배지로 정할 수 있어요. 대표 배지는 랭킹에서 닉네임 옆에 보여요."}
      </p>
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={`notice ${message.ok ? "notice-success" : "notice-error"}`}>
          {message.text}
        </p>
      ) : null}
      {groups.map((group) => {
        const open = group.badges.find((b) => b.key === selected && b.earned) ?? null;
        return (
          <section key={group.category} className="badge-group" aria-labelledby={`badge-group-${group.category}`}>
            <h3 id={`badge-group-${group.category}`} className="badge-group-title">
              {group.label}{" "}
              <span className="muted small">
                {group.badges.filter((b) => b.earned).length} / {group.badges.length}
              </span>
            </h3>
            <ul className="badge-grid">
              {group.badges.map((b) => (
                <BadgeCell
                  key={b.key}
                  state={b}
                  featured={data.featured === b.key}
                  selected={selected === b.key}
                  onSelect={onSelect}
                />
              ))}
            </ul>
            {open ? (
              <div className="badge-detail" role="region" aria-label={`${badgeName(open.key)} 배지 자세히`}>
                <BadgeIcon badgeKey={open.key} size="lg" decorative />
                <div className="stack-tight">
                  <strong>{badgeName(open.key)}</strong>
                  <span className="muted small">{BADGE_META[open.key].condition}</span>
                  <span className="muted small">획득 · {earnedDate(open.earnedAt)}</span>
                  <button
                    type="button"
                    className={`btn btn-block${data.featured === open.key ? "" : " btn-brand"}`}
                    disabled={busy}
                    onClick={() => onToggleFeatured(open.key)}
                  >
                    {busy ? "저장하는 중…" : data.featured === open.key ? "대표 해제" : "대표로 설정"}
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        );
      })}
    </>
  );
}

type LoadState = { status: "loading" } | { status: "error" } | { status: "ready"; data: MyBadges };

export function BadgeCollectionCard() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [selected, setSelected] = useState<BadgeKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const seenSent = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      await syncBadges(); // 실패해도 목록은 읽는다
      const result = await fetchMyBadges();
      if (!alive) return;
      setState(result === "error" || result.status !== "ok" ? { status: "error" } : { status: "ready", data: result.data });
    })();
    return () => {
      alive = false;
    };
  }, []);

  // NEW 확인 처리: 카드가 화면에 보이면 한 번 (이번 화면에서는 NEW 표시를 그대로 둔다)
  const hasNew = state.status === "ready" && state.data.badges.some((b) => b.isNew);
  useEffect(() => {
    const el = sectionRef.current;
    if (!hasNew || !el || seenSent.current) return;
    const send = () => {
      if (seenSent.current) return;
      seenSent.current = true;
      void markBadgesSeen();
    };
    if (typeof IntersectionObserver === "undefined") {
      send();
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        send();
        observer.disconnect();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNew]);

  const onToggleFeatured = async (key: BadgeKey) => {
    if (state.status !== "ready" || busy) return;
    const next = state.data.featured === key ? null : key;
    setBusy(true);
    setMessage(null);
    const result = await setFeaturedBadge(next);
    setBusy(false);
    if (result === "error") {
      setMessage({ ok: false, text: "대표 배지를 바꾸지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요." });
      return;
    }
    setMessage({ ok: result.status === "ok", text: setFeaturedMessage(result) });
    if (result.status === "ok") {
      setState({ status: "ready", data: { ...state.data, featured: result.featured } });
    }
  };

  return (
    <section ref={sectionRef} id="badges" className="card badge-card" aria-labelledby="badges-title">
      <div className="row row-between">
        <h2 id="badges-title">내 배지</h2>
        {state.status === "ready" ? (
          <span className="chip chip-info">
            <span className="sr-only">얻은 배지 </span>
            {state.data.earnedCount} / {state.data.total}
          </span>
        ) : null}
      </div>
      {state.status === "loading" ? <p className="muted">배지를 불러오는 중…</p> : null}
      {state.status === "error" ? (
        <p className="muted">배지를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
      ) : null}
      {state.status === "ready" ? (
        <BadgeCollectionView
          data={state.data}
          selected={selected}
          onSelect={(key) => setSelected((cur) => (cur === key ? null : key))}
          onToggleFeatured={(key) => void onToggleFeatured(key)}
          busy={busy}
          message={message}
        />
      ) : null}
    </section>
  );
}
