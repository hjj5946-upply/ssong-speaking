"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { BoltIcon, FlameIcon, TrophyIcon } from "@/components/Icons";
import { useApp } from "@/features/app/AppShell";
import {
  FRIEND_CODE_PATTERN,
  addFriendMessage,
  normalizeFriendCode,
  weekRangeLabel,
  type FriendCodeResult,
  type RankingResult,
  type WeeklyRanking,
} from "@/lib/gamification/gamification";
import { addFriend, fetchFriendCode, fetchWeeklyRanking } from "./api";

type Loaded = { key: string; ranking: RankingResult | "error"; code: FriendCodeResult | "error" };

/** 랭킹과 내 친구 코드를 함께 읽는다. reload 로 다시 읽는다 (친구 추가 후 등) */
function useRankingData(userId: string) {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = `${userId}:${round}`;
  const reload = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    Promise.all([fetchWeeklyRanking(), fetchFriendCode()]).then(([ranking, code]) => {
      if (alive) setLoaded({ key, ranking, code });
    });
    return () => {
      alive = false;
    };
  }, [key]);

  // 다시 읽는 동안에는 이전 값을 그대로 보여 준다 (친구 추가 직후 화면이 비지 않게)
  return { loaded, reload };
}

// 랭킹 탭: 이번 주 순위(나와 친구) + 내 친구 코드 + 친구 코드 입력.
// 친구가 없으면 코드 안내를 먼저 보여 준다.
export function RankingTab() {
  const { user } = useApp();
  const { loaded, reload } = useRankingData(user.id);
  const ranking = loaded?.ranking;
  const code = loaded?.code;
  const ready = ranking && ranking !== "error" && ranking.status === "ok" ? ranking.ranking : null;
  const failed = loaded !== null && (ranking === "error" || code === "error");
  const noFriends = ready !== null && ready.friendCount === 0;

  // 카드는 key 로 구분한다: 첫 친구를 추가해 순서가 바뀌어도 같은 카드로 남아 결과 메시지가 사라지지 않는다
  const codeCard = (
    <FriendCodeCard key="code" code={code && code !== "error" && code.status === "ok" ? code.code : null} />
  );
  const addCard = <AddFriendCard key="add" onAdded={reload} />;
  const intro = (
    <section key="intro" className="card notice-info ranking-intro">
      <p className="option-card-title">친구와 함께 이번 주 XP를 겨뤄 보세요</p>
      <p>내 코드를 친구에게 알려 주거나, 친구의 코드를 입력하면 바로 친구가 돼요.</p>
    </section>
  );
  const rankingCard = ready ? <RankingCard key="ranking" ranking={ready} /> : null;
  const cards = noFriends ? [intro, codeCard, addCard, rankingCard] : [rankingCard, addCard, codeCard];

  return (
    <main className="container">
      <h1>랭킹</h1>
      {failed ? (
        <div className="stack">
          <p role="alert" className="notice notice-error">
            랭킹을 불러오지 못했어요.
          </p>
          <button type="button" className="btn" onClick={reload}>
            다시 시도
          </button>
        </div>
      ) : null}
      {loaded === null ? <p className="muted">순위를 불러오는 중…</p> : null}
      {cards}
    </main>
  );
}

function RankingCard({ ranking }: { ranking: WeeklyRanking }) {
  return (
    <section className="card" aria-labelledby="ranking-title">
      <div className="stack-tight">
        <h2 id="ranking-title">이번 주 순위</h2>
        <p className="muted small">
          {weekRangeLabel(ranking.weekStart)} · 매주 월요일 0시(한국 시간)에 새로 시작해요
        </p>
      </div>
      <ol className="ranking-list">
        {ranking.entries.map((entry) => (
          <li key={`${entry.rank}-${entry.nickname}`} className={`ranking-row${entry.isMe ? " is-me" : ""}`}>
            <span className="ranking-rank">
              {entry.rank === 1 ? <TrophyIcon className="ranking-trophy" /> : null}
              {entry.rank}위
            </span>
            <span className="ranking-name">
              <span className="ranking-nickname">{entry.nickname}</span>
              {entry.isMe ? <span className="chip chip-info">나</span> : null}
            </span>
            <span className="ranking-stats">
              <span className="ranking-xp">
                <BoltIcon className="xp-icon" />
                <strong>{entry.xp}</strong> XP
              </span>
              <span className="ranking-streak">
                <FlameIcon className="streak-icon" />
                <span className="sr-only">연속 출석 </span>
                {entry.streak}일
              </span>
            </span>
          </li>
        ))}
      </ol>
      {ranking.friendCount === 0 ? (
        <p className="muted small">친구를 추가하면 여기서 함께 순위를 볼 수 있어요.</p>
      ) : (
        <p className="muted small">XP가 같으면 그 점수에 먼저 도달한 사람이 위예요.</p>
      )}
    </section>
  );
}

type CopyState = "idle" | "copied" | "failed";

const COPY_WAIT_MS = 2000;

function FriendCodeCard({ code }: { code: string | null }) {
  const [copy, setCopy] = useState<CopyState>("idle");

  const onCopy = async () => {
    if (!code) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard 없음");
      // 권한 대기 등으로 끝나지 않는 환경이 있어 기다리는 시간을 제한한다
      await Promise.race([
        navigator.clipboard.writeText(code),
        new Promise((_, reject) => setTimeout(() => reject(new Error("clipboard 시간 초과")), COPY_WAIT_MS)),
      ]);
      setCopy("copied");
    } catch {
      // 카카오톡 인앱 등에서는 클립보드가 막혀 있을 수 있다 → 길게 눌러 복사 안내
      setCopy("failed");
    }
  };

  return (
    <section className="card" aria-labelledby="my-code-title">
      <h2 id="my-code-title">내 친구 코드</h2>
      <p className="muted">친구가 이 코드를 입력하면 서로 친구가 돼요.</p>
      <p className="friend-code" aria-label={code ? `내 친구 코드 ${code.split("").join(" ")}` : undefined}>
        {code ?? "…"}
      </p>
      <button type="button" className="btn btn-brand btn-block btn-lg" disabled={!code} onClick={() => void onCopy()}>
        코드 복사
      </button>
      <p className="small" role="status">
        {copy === "copied" ? "복사했어요. 친구에게 보내 주세요." : null}
        {copy === "failed" ? "복사가 안 됐어요. 위의 코드를 길게 눌러 복사해 주세요." : null}
      </p>
    </section>
  );
}

function AddFriendCard({ onAdded }: { onAdded: () => void }) {
  const inputId = useId();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const code = normalizeFriendCode(value);
    if (!FRIEND_CODE_PATTERN.test(code)) {
      // 형식이 틀린 입력은 서버에 보내지 않는다 (실패 횟수에도 안 들어간다)
      setMessage({
        ok: false,
        text: /[0O1IL]/.test(code)
          ? "코드에는 0, O, 1, I, L을 쓰지 않아요. 8자리 코드를 다시 확인해 주세요."
          : "코드는 8자리예요. 다시 확인해 주세요.",
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    const result = await addFriend(code);
    setBusy(false);
    if (result === "error") {
      setMessage({ ok: false, text: "친구를 추가하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요." });
      return;
    }
    setMessage({ ok: result.status === "ok", text: addFriendMessage(result) });
    if (result.status === "ok") {
      setValue("");
      onAdded();
    }
  };

  return (
    <section className="card" aria-labelledby="add-friend-title">
      <h2 id="add-friend-title">친구 추가</h2>
      <form className="stack" onSubmit={(e) => void onSubmit(e)}>
        <div className="field">
          <label htmlFor={inputId}>친구 코드 8자리</label>
          <input
            id={inputId}
            className="input input-code"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="예: ABCD2345"
            maxLength={12}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            aria-invalid={message !== null && !message.ok}
            aria-describedby={message ? `${inputId}-msg` : undefined}
          />
        </div>
        {message ? (
          <p
            id={`${inputId}-msg`}
            role={message.ok ? "status" : "alert"}
            className={`notice ${message.ok ? "notice-success" : "notice-error"}`}
          >
            {message.text}
          </p>
        ) : null}
        <button type="submit" className="btn btn-brand btn-block btn-lg" disabled={busy || value.trim() === ""}>
          {busy ? "확인하는 중…" : "친구 추가"}
        </button>
      </form>
    </section>
  );
}
