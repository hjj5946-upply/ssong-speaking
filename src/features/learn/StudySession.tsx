"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LoadingScreen } from "@/features/auth/components";
import { SETTINGS_ROUTE } from "@/features/app/AppShell";
import { DAILY_NEW_WORDS, REVIEW_SET_SIZE } from "@/lib/learn/config";
import type { SessionKind, StartSessionResult } from "@/lib/learn/session";
import { levelLabel, purposeLabel } from "@/lib/onboarding/options";
import { settingsHref } from "@/lib/settings/settings";
import { SessionRunner } from "./SessionRunner";
import { startSession } from "./api";

const COUNT: Record<SessionKind, number> = { new: DAILY_NEW_WORDS, review: REVIEW_SET_SIZE };
const LOADING: Record<SessionKind, string> = {
  new: "오늘의 단어를 고르는 중…",
  review: "복습할 단어를 고르는 중…",
};

// 세션 시작(서버 선정) → 상태별 화면 → SessionRunner. [한 세트 더]는 round 를 올려 다시 시작한다.
// 새로고침하면 서버가 미제출 세션을 그대로 돌려주므로 같은 문제로 처음부터 다시 시작한다.
function SessionLoader({ kind }: { kind: SessionKind }) {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<{ round: number; result: StartSessionResult | "error" } | null>(null);
  const router = useRouter();

  useEffect(() => {
    let alive = true;
    startSession(kind, COUNT[kind]).then((result) => {
      if (alive) setLoaded({ round, result });
    });
    return () => {
      alive = false;
    };
  }, [kind, round]);

  const result = loaded && loaded.round === round ? loaded.result : null;

  // 설정이 없으면(다른 기기에서 지운 경우 등) 설정 화면으로
  const needsSettings = result !== null && result !== "error" && result.status === "no_settings";
  useEffect(() => {
    if (needsSettings) router.replace(SETTINGS_ROUTE);
  }, [needsSettings, router]);

  if (result === null || needsSettings) return <LoadingScreen label={LOADING[kind]} />;

  if (result === "error" || result.status === "not_registered" || result.status === "not_authenticated") {
    return (
      <main className="container center-screen">
        <h1>{kind === "new" ? "학습을" : "복습을"} 시작하지 못했어요</h1>
        <p role="alert" className="notice notice-error">
          인터넷 연결을 확인하고 다시 시도해 주세요.
        </p>
        <button type="button" className="btn btn-brand btn-block btn-lg" onClick={() => setRound((n) => n + 1)}>
          다시 시도
        </button>
        <Link href="/home/" className="btn btn-block btn-lg">
          홈으로
        </Link>
      </main>
    );
  }

  if (result.status === "empty") {
    return (
      <main className="container center-screen">
        <h1>오늘 복습할 단어가 없어요</h1>
        <p className="muted">새 단어를 배우면 잊을 때쯤 여기서 다시 보여 드려요.</p>
        <Link href="/learn/" className="btn btn-brand btn-block btn-lg">
          새 단어 배우러 가기
        </Link>
        <Link href="/home/" className="btn btn-block btn-lg">
          홈으로
        </Link>
      </main>
    );
  }

  if (result.status === "no_content") {
    return (
      <main className="container center-screen">
        <h1>이 수준의 단어는 준비 중이에요</h1>
        <p className="muted">
          {levelLabel(result.level)} 단어를 아직 넣지 않았어요. 다른 수준이나 목적으로 바꾸면 바로 시작할 수 있어요.
        </p>
        <Link href={settingsHref(SETTINGS_ROUTE, "learn")} className="btn btn-brand btn-block btn-lg">
          수준·목적 바꾸기
        </Link>
        <Link href="/home/" className="btn btn-block btn-lg">
          홈으로
        </Link>
      </main>
    );
  }

  if (result.status === "exhausted") {
    return (
      <main className="container center-screen">
        <h1>준비된 단어를 모두 학습했어요</h1>
        <p className="muted">
          {purposeLabel(result.purpose)} · {levelLabel(result.level)}의 새 단어를 다 봤어요. 수준이나 목적을 바꾸면
          다른 단어로 이어서 배울 수 있어요.
        </p>
        <Link href={settingsHref(SETTINGS_ROUTE, "learn")} className="btn btn-brand btn-block btn-lg">
          수준·목적 바꾸기
        </Link>
        <Link href="/home/" className="btn btn-block btn-lg">
          홈으로
        </Link>
      </main>
    );
  }

  // 여기까지 오면 ok 만 남는다 (no_settings 는 위에서 설정 화면으로 이동 중)
  if (result.status !== "ok") return <LoadingScreen />;

  return (
    <SessionRunner key={result.session.sessionId} session={result.session} onAgain={() => setRound((n) => n + 1)} />
  );
}

/** 오늘의 학습(새 단어) 한 세트 */
export function StudySession() {
  return <SessionLoader kind="new" />;
}

/** 복습 한 세트 */
export function ReviewSession() {
  return <SessionLoader kind="review" />;
}
