"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BoltIcon, CheckIcon, CrossIcon, SpeakerIcon } from "@/components/Icons";
import { SETTINGS_ROUTE } from "@/features/app/AppShell";
import { playFeedback, playXpGain, unlockAudio } from "@/features/app/sound";
import { LoadingScreen } from "@/features/auth/components";
import { StepLayout } from "@/features/guest/StepLayout";
import { NewBadgesNotice } from "@/features/badges/NewBadgesNotice";
import { useTts } from "@/features/guest/useTts";
import { StudySettingTag } from "@/features/learn/StudySettingTag";
import {
  buildCapNotice,
  canCheck,
  firstUnanswered,
  placedPieces,
  placePiece,
  remainingPieces,
  removePiece,
  type BuildAnswer,
  type BuildXp,
  type FinishedBuild,
  type StartBuildResult,
  type StartedBuild,
} from "@/lib/build/session";
import { levelLabel, purposeLabel } from "@/lib/onboarding/options";
import { settingsHref } from "@/lib/settings/settings";
import { answerBuild, finishBuild, startBuild } from "./api";

const SPEECH_LANG = "en-US";

// 세션 시작(서버 선정·섞기) → 상태별 화면 → BuildRunner. [한 세트 더]는 round 를 올려 다시 시작한다.
export function BuildSession() {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<{ round: number; result: StartBuildResult | "error" } | null>(null);
  const router = useRouter();

  useEffect(() => {
    let alive = true;
    startBuild().then((result) => {
      if (alive) setLoaded({ round, result });
    });
    return () => {
      alive = false;
    };
  }, [round]);

  const result = loaded && loaded.round === round ? loaded.result : null;
  const needsSettings = result !== null && result !== "error" && result.status === "no_settings";
  useEffect(() => {
    if (needsSettings) router.replace(SETTINGS_ROUTE);
  }, [needsSettings, router]);

  if (result === null || needsSettings) return <LoadingScreen label="문장을 고르는 중…" />;

  if (result === "error" || result.status === "not_registered" || result.status === "not_authenticated") {
    return (
      <main className="container center-screen">
        <h1>문장 만들기를 시작하지 못했어요</h1>
        <p role="alert" className="notice notice-error">
          인터넷 연결을 확인하고 다시 시도해 주세요.
        </p>
        <button type="button" className="btn btn-brand btn-block btn-lg" onClick={() => setRound((n) => n + 1)}>
          다시 시도
        </button>
        <Link href="/learn/" className="btn btn-block btn-lg">
          학습 탭으로
        </Link>
      </main>
    );
  }

  if (result.status === "no_content") {
    return (
      <main className="container center-screen">
        <h1>이 수준의 문장은 준비 중이에요</h1>
        <p className="muted">
          {levelLabel(result.level)} · {purposeLabel(result.purpose)} 문장을 아직 넣지 않았어요. 다른 수준이나 목적으로
          바꾸면 바로 시작할 수 있어요.
        </p>
        <Link href={settingsHref(SETTINGS_ROUTE, "learn")} className="btn btn-brand btn-block btn-lg">
          수준·목적 바꾸기
        </Link>
        <Link href="/learn/" className="btn btn-block btn-lg">
          학습 탭으로
        </Link>
      </main>
    );
  }

  if (result.status !== "ok") return <LoadingScreen />;
  return <BuildRunner key={result.session.sessionId} session={result.session} onAgain={() => setRound((n) => n + 1)} />;
}

/** 현재 문항의 상태 */
type Turn =
  | { kind: "assembling" }
  | { kind: "checking" }
  | { kind: "checked"; answer: BuildAnswer }
  | { kind: "answerFailed"; message: string; resend: boolean };

type Phase =
  | { kind: "practice" }
  | { kind: "finishing" }
  | { kind: "finishFailed"; retryable: boolean }
  | { kind: "stopped"; title: string; message: string }
  | { kind: "result"; finished: FinishedBuild };

// 한 세트 진행: 문항마다 조각을 눌러 문장 조립 → [확인](서버 판정) → 정답 문장 표시 → [다음]. 끝나면 마감(서버 XP) → 결과.
// 문항마다 서버에 바로 저장되므로 중간에 나갔다 오면 다음 문항부터 이어 한다.
function BuildRunner({ session, onAgain }: { session: StartedBuild; onAgain: () => void }) {
  const total = session.items.length;
  const resumeAt = firstUnanswered(session.items);
  const [index, setIndex] = useState(resumeAt === -1 ? total : resumeAt);
  const [placed, setPlaced] = useState<number[]>([]);
  const [turn, setTurn] = useState<Turn>({ kind: "assembling" });
  const [phase, setPhase] = useState<Phase>({ kind: "practice" });
  const busy = useRef(false);
  const tts = useTts(SPEECH_LANG);

  const progress = (done: number) => ({
    current: done,
    total,
    label: "문장 만들기 진행도",
    valueText: `${total}문장 중 ${done}문장 완료`,
  });

  const finish = async () => {
    if (busy.current) return;
    busy.current = true;
    setPhase({ kind: "finishing" });
    const response = await finishBuild(session.sessionId);
    busy.current = false;
    if (response === "error") setPhase({ kind: "finishFailed", retryable: true });
    else if (response.status === "ok" || response.status === "already_finished") {
      if (response.status === "ok" && response.xp.total > 0) playXpGain();
      setPhase({ kind: "result", finished: response });
    } else setPhase({ kind: "finishFailed", retryable: false });
  };

  if (phase.kind === "finishing") return <LoadingScreen label="결과를 기록하는 중…" />;

  if (phase.kind === "finishFailed" || phase.kind === "stopped") {
    const retryable = phase.kind === "finishFailed" && phase.retryable;
    return (
      <main className="container center-screen">
        <h1>{phase.kind === "stopped" ? phase.title : "결과를 저장하지 못했어요"}</h1>
        <p role="alert" className="notice notice-error">
          {phase.kind === "stopped"
            ? phase.message
            : retryable
              ? "인터넷 연결을 확인하고 다시 시도해 주세요. 푼 문장은 이미 저장되어 있어요."
              : "이 세트는 저장할 수 없는 상태예요. 새 세트로 다시 시작해 주세요."}
        </p>
        {retryable ? (
          <button
            type="button"
            className="btn btn-brand btn-block btn-lg"
            onClick={() => {
              unlockAudio();
              void finish();
            }}
          >
            다시 저장
          </button>
        ) : (
          <button type="button" className="btn btn-brand btn-block btn-lg" onClick={onAgain}>
            새 세트 시작
          </button>
        )}
        <Link href="/learn/" className="btn btn-block btn-lg">
          학습 탭으로
        </Link>
      </main>
    );
  }

  if (phase.kind === "result") {
    return <BuildResult session={session} finished={phase.finished} progress={progress(total)} onAgain={onAgain} />;
  }

  const item = session.items[index];

  // 이어하기로 열었는데 모든 문항에 이미 답한 세트: 바로 결과 보기
  if (!item) {
    return (
      <StepLayout progress={progress(total)} backHref="/learn/" title="모든 문장을 풀었어요">
        <p className="muted">이 세트의 문장을 모두 풀었어요. 결과를 확인해 주세요.</p>
        <button
          type="button"
          className="btn btn-brand btn-block btn-lg"
          onClick={() => {
            unlockAudio();
            void finish();
          }}
        >
          결과 보기
        </button>
      </StepLayout>
    );
  }

  const checked = turn.kind === "checked" ? turn.answer : null;
  const locked = turn.kind === "checking" || checked !== null;
  const ready = canCheck(item.pieces, placed);
  const isLast = index === total - 1;

  const check = async () => {
    if (busy.current || !ready) return;
    busy.current = true;
    unlockAudio(); // 판정 응답(비동기) 뒤 효과음을 위해 터치 안에서 깨워 둔다
    setTurn({ kind: "checking" });
    const response = await answerBuild(session.sessionId, item.ord, placed);
    busy.current = false;
    if (response === "error") {
      setTurn({
        kind: "answerFailed",
        message: "인터넷 연결을 확인하고 다시 시도해 주세요. 만든 문장은 그대로 있어요.",
        resend: true,
      });
      return;
    }
    switch (response.status) {
      case "ok":
      case "already_answered":
        if (response.correct) playFeedback(true);
        setTurn({ kind: "checked", answer: response });
        return;
      case "invalid_order":
        setPlaced([]);
        setTurn({ kind: "answerFailed", message: "조각을 다시 놓아 주세요.", resend: false });
        return;
      case "finished":
        // 다른 화면(기기)에서 이미 마감한 세트: 저장된 결과를 보여 준다
        void finish();
        return;
      case "expired":
        setPhase({
          kind: "stopped",
          title: "시간이 지난 세트예요",
          message: "만든 지 12시간이 지나 이어 할 수 없어요. 새 세트로 다시 시작해 주세요.",
        });
        return;
      default:
        setPhase({
          kind: "stopped",
          title: "세트를 찾을 수 없어요",
          message: "로그인 상태를 확인하고 새 세트로 다시 시작해 주세요.",
        });
    }
  };

  const next = () => {
    if (isLast) {
      unlockAudio(); // 결과의 XP 획득음을 위해 터치 안에서 깨워 둔다
      void finish();
      return;
    }
    setIndex(index + 1);
    setPlaced([]);
    setTurn({ kind: "assembling" });
  };

  const footer = checked ? (
    <button type="button" className="btn btn-brand btn-block btn-lg" onClick={next} autoFocus>
      {isLast ? "결과 보기" : "다음"}
    </button>
  ) : (
    <button
      type="button"
      className="btn btn-brand btn-block btn-lg"
      disabled={!ready || turn.kind === "checking"}
      onClick={() => void check()}
    >
      {turn.kind === "checking" ? "확인하는 중…" : turn.kind === "answerFailed" && turn.resend ? "다시 확인" : "확인"}
    </button>
  );

  const inSentence = placedPieces(item.pieces, placed);
  const inBank = remainingPieces(item.pieces, placed);

  return (
    <StepLayout
      progress={progress(index)}
      backHref="/learn/"
      title="뜻에 맞게 문장을 만들어 보세요"
      description={`${index + 1} / ${total}`}
      footer={footer}
    >
      <StudySettingTag level={session.level} purpose={session.purpose} />
      {index === resumeAt && session.filledFromDaily ? (
        <p className="notice notice-info" role="status">
          {purposeLabel(session.purpose)} 문장이 아직 적어서 일상 회화 문장을 함께 넣었어요.
        </p>
      ) : null}
      {index === resumeAt && session.resumed && resumeAt > 0 ? (
        <p className="notice notice-info" role="status">
          하던 세트를 이어서 보여 드려요. 앞에서 푼 {resumeAt}문장은 저장되어 있어요.
        </p>
      ) : null}
      {index === resumeAt && session.todayBuildXp >= session.dailyCap ? (
        <p className="notice notice-info" role="status">
          오늘 문장 만들기 XP 상한({session.dailyCap} XP)에 닿았어요. 푼 기록과 출석은 그대로 남아요.
        </p>
      ) : null}

      <section className="card" key={item.ord} aria-label="문제">
        <p className="quiz-prompt-label">이 뜻의 영어 문장</p>
        <p className="build-translation">{item.translation}</p>
      </section>

      <div
        className={`build-answer${checked ? (checked.correct ? " is-correct" : " is-wrong") : ""}`}
        role="group"
        aria-label="내가 만든 문장"
      >
        {inSentence.length === 0 ? (
          <p className="muted small build-placeholder">아래 단어를 순서대로 눌러 주세요</p>
        ) : (
          inSentence.map((p) => (
            <button
              key={p.id}
              type="button"
              className="piece"
              lang="en"
              disabled={locked}
              aria-label={locked ? p.text : `${p.text} 빼기`}
              onClick={() => setPlaced((prev) => removePiece(prev, p.id))}
            >
              {p.text}
            </button>
          ))
        )}
      </div>

      {!checked ? (
        <div className="build-bank" role="group" aria-label="단어 조각">
          {inBank.map((p) => (
            <button
              key={p.id}
              type="button"
              className="piece"
              lang="en"
              disabled={locked}
              onClick={() => setPlaced((prev) => placePiece(item.pieces, prev, p.id))}
            >
              {p.text}
            </button>
          ))}
        </div>
      ) : null}

      {turn.kind === "answerFailed" ? (
        <p className="notice notice-error" role="alert">
          {turn.message}
        </p>
      ) : null}

      {checked ? (
        <div className="stack" role="status">
          <p className={`result ${checked.correct ? "result-correct" : "result-wrong"}`}>
            {checked.correct ? <CheckIcon /> : <CrossIcon />}
            {checked.correct ? "정답이에요!" : "아쉬워요. 정답을 확인해 보세요"}
          </p>
          <article className="card">
            <p className="quiz-prompt-label">정답</p>
            <div className="row row-between row-nowrap">
              <p className="quiz-sentence" lang="en">
                {checked.sentence}
              </p>
              <button
                type="button"
                className="icon-btn icon-btn-outline"
                aria-label="정답 문장 듣기"
                disabled={!tts.available}
                onClick={() => tts.speak(checked.sentence)}
              >
                <SpeakerIcon />
              </button>
            </div>
            <p className="quiz-sentence-ko">{checked.translation}</p>
            {!tts.available ? <p className="muted small">{tts.unavailableText}</p> : null}
          </article>
        </div>
      ) : null}
    </StepLayout>
  );
}

// 결과: 정답 수, 획득 XP(서버 기록), 상한 안내, 문항별 정오. 말하기 결과 화면과 같은 구성.
function BuildResult({
  session,
  finished,
  progress,
  onAgain,
}: {
  session: StartedBuild;
  finished: FinishedBuild;
  progress: { current: number; total: number; label: string; valueText: string };
  onAgain: () => void;
}) {
  const notice = buildCapNotice(finished.xp, finished.dailyCap);
  return (
    <StepLayout progress={progress} title="문장 만들기 완료!">
      <StudySettingTag level={session.level} purpose={session.purpose} />
      <section className="card center" aria-live="polite">
        <p className="score">
          {finished.total}문장 중 <strong>{finished.correct}</strong>문장 정답
        </p>
      </section>
      <NewBadgesNotice syncKey={session.sessionId} />
      <BuildXpCard xp={finished.xp} />
      {notice ? (
        <p className="notice notice-info" role="status">
          {notice}
        </p>
      ) : null}
      {!finished.completed ? (
        <p className="notice notice-info" role="status">
          풀지 않은 문장이 있어서 세트 완료 보너스는 받지 못했어요.
        </p>
      ) : null}
      <section className="card" aria-labelledby="build-results-title">
        <h2 id="build-results-title">문장별 결과</h2>
        <ul className="wrong-list">
          {finished.results.map((r) => (
            <li key={r.ord}>
              {r.correct ? <CheckIcon className="xp-icon" /> : <CrossIcon className="wrong-icon" />}
              <span className="sr-only">{r.correct ? "(정답)" : r.answered ? "(오답)" : "(풀지 않음)"}</span>
              <span lang="en" className="wrong-word">
                {r.sentence}
              </span>
              <span className="muted small">
                {r.translation}
                {r.answered ? "" : " · 풀지 않음"}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <div className="stack">
        <button type="button" className="btn btn-brand btn-block btn-lg" onClick={onAgain}>
          한 세트 더
        </button>
        <Link href="/home/" className="btn btn-block btn-lg">
          홈으로
        </Link>
      </div>
    </StepLayout>
  );
}

function BuildXpCard({ xp }: { xp: BuildXp }) {
  return (
    <section className="card xp-earned" aria-labelledby="build-xp-title">
      <h2 id="build-xp-title" className="xp-earned-title">
        <BoltIcon className="xp-icon" />
        <span>
          이번 세트 <strong>+{xp.total} XP</strong>
        </span>
      </h2>
      <ul className="xp-breakdown">
        <li>
          <span>맞힌 문장</span>
          <strong>+{xp.sentence} XP</strong>
        </li>
        <li>
          <span>세트 완료 보너스</span>
          <strong>+{xp.bonus} XP</strong>
        </li>
        <li className="xp-breakdown-total">
          <span>합계</span>
          <strong>{xp.total} XP</strong>
        </li>
      </ul>
    </section>
  );
}
