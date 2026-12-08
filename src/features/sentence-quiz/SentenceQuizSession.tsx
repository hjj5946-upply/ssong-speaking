"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BoltIcon, CheckIcon, CrossIcon } from "@/components/Icons";
import { SETTINGS_ROUTE } from "@/features/app/AppShell";
import { playFeedback, playXpGain, unlockAudio } from "@/features/app/sound";
import { LoadingScreen } from "@/features/auth/components";
import { StepLayout } from "@/features/guest/StepLayout";
import { NewBadgesNotice } from "@/features/badges/NewBadgesNotice";
import { StudySettingTag } from "@/features/learn/StudySettingTag";
import { splitBlank } from "@/lib/learn/display";
import { levelLabel, purposeLabel } from "@/lib/onboarding/options";
import {
  SENTENCE_QUIZ_TITLE,
  choiceMark,
  firstUnansweredItem,
  missedResults,
  sentenceQuizCapNotice,
  type FinishedSentenceQuiz,
  type SentenceQuizAnswer,
  type SentenceQuizItem,
  type SentenceQuizKind,
  type SentenceQuizXp,
  type StartSentenceQuizResult,
  type StartedSentenceQuiz,
} from "@/lib/sentenceQuiz/session";
import { settingsHref } from "@/lib/settings/settings";
import { answerSentenceQuiz, finishSentenceQuiz, startSentenceQuiz } from "./api";

/** 종류별 문구·돌아갈 곳 */
const TEXT: Record<SentenceQuizKind, { name: string; exit: string; exitLabel: string; done: string; loading: string }> = {
  quiz: { name: "문장 퀴즈", exit: "/learn/", exitLabel: "학습 탭으로", done: "문장 퀴즈 완료!", loading: "문장을 고르는 중…" },
  review: {
    name: "문장 복습",
    exit: "/review/",
    exitLabel: "복습 탭으로",
    done: "문장 복습 완료!",
    loading: "복습할 문장을 모으는 중…",
  },
};

// 세션 시작(서버 선정·문항 만들기) → 상태별 화면 → QuizRunner. [한 세트 더]는 round 를 올려 다시 시작한다.
export function SentenceQuizSession({ kind }: { kind: SentenceQuizKind }) {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<{ round: number; result: StartSentenceQuizResult | "error" } | null>(null);
  const router = useRouter();
  const text = TEXT[kind];

  useEffect(() => {
    let alive = true;
    startSentenceQuiz(kind).then((result) => {
      if (alive) setLoaded({ round, result });
    });
    return () => {
      alive = false;
    };
  }, [round, kind]);

  const result = loaded && loaded.round === round ? loaded.result : null;
  const needsSettings = result !== null && result !== "error" && result.status === "no_settings";
  useEffect(() => {
    if (needsSettings) router.replace(SETTINGS_ROUTE);
  }, [needsSettings, router]);

  if (result === null || needsSettings) return <LoadingScreen label={text.loading} />;

  if (result === "error" || result.status === "not_registered" || result.status === "not_authenticated") {
    return (
      <main className="container center-screen">
        <h1>{text.name}를 시작하지 못했어요</h1>
        <p role="alert" className="notice notice-error">
          인터넷 연결을 확인하고 다시 시도해 주세요.
        </p>
        <button type="button" className="btn btn-brand btn-block btn-lg" onClick={() => setRound((n) => n + 1)}>
          다시 시도
        </button>
        <Link href={text.exit} className="btn btn-block btn-lg">
          {text.exitLabel}
        </Link>
      </main>
    );
  }

  if (result.status === "empty") {
    return (
      <main className="container center-screen">
        <h1>오늘 복습할 문장이 없어요</h1>
        <p className="muted">문장 퀴즈를 풀면 잊을 때쯤 여기서 다시 보여 드려요.</p>
        <Link href="/learn/sentence-quiz/" className="btn btn-brand btn-block btn-lg">
          문장 퀴즈 풀기
        </Link>
        <Link href="/review/" className="btn btn-block btn-lg">
          복습 탭으로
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
        <Link href={text.exit} className="btn btn-block btn-lg">
          {text.exitLabel}
        </Link>
      </main>
    );
  }

  if (result.status !== "ok") return <LoadingScreen />;
  return (
    <QuizRunner key={result.session.sessionId} session={result.session} onAgain={() => setRound((n) => n + 1)} />
  );
}

/** 현재 문항의 상태 */
type Turn =
  | { kind: "choosing" }
  | { kind: "checking"; picked: number }
  | { kind: "checked"; answer: SentenceQuizAnswer }
  | { kind: "answerFailed"; picked: number | null; message: string };

type Phase =
  | { kind: "practice" }
  | { kind: "finishing" }
  | { kind: "finishFailed"; retryable: boolean }
  | { kind: "stopped"; title: string; message: string }
  | { kind: "result"; finished: FinishedSentenceQuiz };

// 한 세트 진행: 보기를 누르면 바로 서버 판정 → 정답·오답 표시(색 + 아이콘) → [다음]. 끝나면 마감(서버 XP) → 결과.
// 문항마다 서버에 바로 저장되므로 중간에 나갔다 오면 다음 문항부터 이어 한다.
function QuizRunner({ session, onAgain }: { session: StartedSentenceQuiz; onAgain: () => void }) {
  const text = TEXT[session.kind];
  const total = session.items.length;
  const resumeAt = firstUnansweredItem(session.items);
  const [index, setIndex] = useState(resumeAt === -1 ? total : resumeAt);
  const [turn, setTurn] = useState<Turn>({ kind: "choosing" });
  const [phase, setPhase] = useState<Phase>({ kind: "practice" });
  const busy = useRef(false);

  const progress = (done: number) => ({
    current: done,
    total,
    label: `${text.name} 진행도`,
    valueText: `${total}문장 중 ${done}문장 완료`,
  });

  const finish = async () => {
    if (busy.current) return;
    busy.current = true;
    setPhase({ kind: "finishing" });
    const response = await finishSentenceQuiz(session.sessionId);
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
        <Link href={text.exit} className="btn btn-block btn-lg">
          {text.exitLabel}
        </Link>
      </main>
    );
  }

  if (phase.kind === "result") {
    return <QuizResult session={session} finished={phase.finished} progress={progress(total)} onAgain={onAgain} />;
  }

  const item = session.items[index];

  // 이어하기로 열었는데 모든 문항에 이미 답한 세트: 바로 결과 보기
  if (!item) {
    return (
      <StepLayout progress={progress(total)} backHref={text.exit} title="모든 문장을 풀었어요">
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
  const picked = turn.kind === "checking" || turn.kind === "answerFailed" ? turn.picked : null;
  const locked = turn.kind === "checking" || checked !== null;
  const isLast = index === total - 1;

  const pick = async (choice: number) => {
    if (busy.current || locked) return;
    busy.current = true;
    unlockAudio(); // 판정 응답(비동기) 뒤 효과음을 위해 터치 안에서 깨워 둔다
    setTurn({ kind: "checking", picked: choice });
    const response = await answerSentenceQuiz(session.sessionId, item.ord, choice, item.choices.length);
    busy.current = false;
    if (response === "error") {
      setTurn({ kind: "answerFailed", picked: choice, message: "인터넷 연결을 확인하고 다시 골라 주세요." });
      return;
    }
    switch (response.status) {
      case "ok":
      case "already_answered":
        playFeedback(response.correct);
        setTurn({ kind: "checked", answer: response });
        return;
      case "invalid_choice":
        setTurn({ kind: "answerFailed", picked: null, message: "보기를 다시 골라 주세요." });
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
    setTurn({ kind: "choosing" });
  };

  const choicesInEnglish = item.prompt.type === "blank";

  return (
    <StepLayout
      progress={progress(index + (checked ? 1 : 0))}
      backHref={text.exit}
      title={SENTENCE_QUIZ_TITLE[item.prompt.type]}
      description={`${index + 1} / ${total}`}
      footer={
        checked ? (
          <button type="button" className="btn btn-brand btn-block btn-lg" onClick={next} autoFocus>
            {isLast ? "결과 보기" : "다음"}
          </button>
        ) : null
      }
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
      {index === resumeAt && session.todayXp >= session.dailyCap ? (
        <p className="notice notice-info" role="status">
          오늘 문장 퀴즈 XP 상한({session.dailyCap} XP)에 닿았어요. 푼 기록과 출석은 그대로 남아요.
        </p>
      ) : null}

      <QuizPrompt item={item} />

      <div className="choice-list choice-list-lg" key={item.ord}>
        {item.choices.map((choice, i) => {
          const mark = choiceMark(i, picked, checked);
          return (
            <button
              key={choice}
              type="button"
              className={`choice${choicesInEnglish ? " choice-en" : ""}${mark ? ` choice-${mark}` : ""}`}
              disabled={locked}
              aria-pressed={(checked ? checked.choice : picked) === i}
              onClick={() => void pick(i)}
            >
              <span lang={choicesInEnglish ? "en" : undefined}>{choice}</span>
              {mark === "selected" ? (
                <span className="choice-picked" aria-hidden="true">
                  {turn.kind === "checking" ? "확인 중" : "선택"}
                </span>
              ) : null}
              {mark === "correct" ? (
                <>
                  <CheckIcon />
                  <span className="sr-only">(정답)</span>
                </>
              ) : null}
              {mark === "wrong" ? (
                <>
                  <CrossIcon />
                  <span className="sr-only">(내가 고른 오답)</span>
                </>
              ) : null}
            </button>
          );
        })}
      </div>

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
            <p className="quiz-sentence" lang="en">
              {checked.sentence}
            </p>
            <p className="quiz-sentence-ko">{checked.translation}</p>
          </article>
        </div>
      ) : null}
    </StepLayout>
  );
}

// 유형별 문제 내용: 뜻 고르기 = 영어 문장, 빈칸 = 빈칸 문장 + 한국어 뜻(정답이 하나로 정해지게 돕는 힌트)
function QuizPrompt({ item }: { item: SentenceQuizItem }) {
  if (item.prompt.type === "meaning") {
    return (
      <section className="card" aria-label="문제">
        <p className="quiz-prompt-label">이 문장의 뜻은?</p>
        <p className="quiz-sentence" lang="en">
          {item.prompt.sentence}
        </p>
      </section>
    );
  }
  return (
    <section className="quiz-prompt card" aria-label="문제">
      <p className="quiz-sentence" lang="en">
        {splitBlank(item.prompt.blankSentence).map((part, i) =>
          part === null ? (
            <span key={i} className="quiz-blank">
              <span className="sr-only">빈칸</span>
            </span>
          ) : (
            <span key={i}>{part}</span>
          ),
        )}
      </p>
      <p className="quiz-sentence-ko">{item.prompt.translation}</p>
    </section>
  );
}

// 결과: 정답 수, 획득 XP(서버 기록), 상한 안내, 틀린 문장은 뜻과 함께 복기
function QuizResult({
  session,
  finished,
  progress,
  onAgain,
}: {
  session: StartedSentenceQuiz;
  finished: FinishedSentenceQuiz;
  progress: { current: number; total: number; label: string; valueText: string };
  onAgain: () => void;
}) {
  const text = TEXT[session.kind];
  const notice = sentenceQuizCapNotice(finished.xp, finished.dailyCap);
  const missed = missedResults(finished.results);
  return (
    <StepLayout progress={progress} title={text.done}>
      <StudySettingTag level={session.level} purpose={session.purpose} />
      <section className="card center" aria-live="polite">
        <p className="score">
          {finished.total}문장 중 <strong>{finished.correct}</strong>문장 정답
        </p>
      </section>
      <NewBadgesNotice syncKey={session.sessionId} />
      <SentenceQuizXpCard xp={finished.xp} />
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
      {missed.length > 0 ? (
        <section className="card" aria-labelledby="squiz-missed-title">
          <h2 id="squiz-missed-title">다시 볼 문장</h2>
          <p className="muted small">틀린 문장은 다음 복습에 다시 나와요.</p>
          <ul className="wrong-list">
            {missed.map((r) => (
              <li key={r.ord}>
                <CrossIcon className="wrong-icon" />
                <span className="sr-only">{r.answered ? "(오답)" : "(풀지 않음)"}</span>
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
      ) : (
        <p className="result result-correct" role="status">
          <CheckIcon />
          모든 문장을 맞혔어요!
        </p>
      )}
      <div className="stack">
        <button type="button" className="btn btn-brand btn-block btn-lg" onClick={onAgain}>
          {session.kind === "review" ? "남은 문장 복습하기" : "한 세트 더"}
        </button>
        <Link href="/home/" className="btn btn-block btn-lg">
          홈으로
        </Link>
      </div>
    </StepLayout>
  );
}

function SentenceQuizXpCard({ xp }: { xp: SentenceQuizXp }) {
  return (
    <section className="card xp-earned" aria-labelledby="squiz-xp-title">
      <h2 id="squiz-xp-title" className="xp-earned-title">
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
