"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckIcon, CrossIcon, SpeakerIcon } from "@/components/Icons";
import { LoadingScreen } from "@/features/auth/components";
import { SETTINGS_ROUTE } from "@/features/app/AppShell";
import { playFeedback } from "@/features/app/sound";
import { StepLayout } from "@/features/guest/StepLayout";
import { useTts } from "@/features/guest/useTts";
import { DAILY_NEW_WORDS } from "@/lib/learn/config";
import { filledFromDailyNotice } from "@/lib/learn/display";
import {
  buildAnswerPayload,
  buildStudyQuiz,
  summarize,
  type AnswerRecord,
  type StartSessionResult,
  type StartedSession,
  type StudyQuizQuestion,
  type StudyWord,
} from "@/lib/learn/session";
import { levelLabel, purposeLabel } from "@/lib/onboarding/options";
import { defaultRng } from "@/lib/random";
import { settingsHref } from "@/lib/settings/settings";
import { StudySettingTag } from "./StudySettingTag";
import { startSession, submitAnswers } from "./api";

const TTS_LANG = "en-US";
const PROGRESS_LABEL = "오늘의 학습 진행도";

// 오늘의 학습 한 세트: 서버가 고른 신규 단어 → 카드 → 뜻 고르기 → 결과(서버에 기록)
// 새로고침하면 서버가 미제출 세션을 그대로 돌려주므로 같은 단어로 첫 카드부터 다시 시작한다.
export function StudySession() {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<{ round: number; result: StartSessionResult | "error" } | null>(null);
  const router = useRouter();

  useEffect(() => {
    let alive = true;
    startSession(DAILY_NEW_WORDS).then((result) => {
      if (alive) setLoaded({ round, result });
    });
    return () => {
      alive = false;
    };
  }, [round]);

  const result = loaded && loaded.round === round ? loaded.result : null;

  // 설정이 없으면(다른 기기에서 지운 경우 등) 설정 화면으로
  const needsSettings = result !== null && result !== "error" && result.status === "no_settings";
  useEffect(() => {
    if (needsSettings) router.replace(SETTINGS_ROUTE);
  }, [needsSettings, router]);

  if (result === null || needsSettings) return <LoadingScreen label="오늘의 단어를 고르는 중…" />;

  if (result === "error" || result.status === "not_registered" || result.status === "not_authenticated") {
    return (
      <main className="container center-screen">
        <h1>학습을 시작하지 못했어요</h1>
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

type Phase =
  | { kind: "learn"; index: number }
  | { kind: "quiz"; index: number; picked: string | null }
  | { kind: "submitting" }
  | { kind: "submitFailed"; retryable: boolean }
  | { kind: "result" };

function SessionRunner({ session, onAgain }: { session: StartedSession; onAgain: () => void }) {
  const [phase, setPhase] = useState<Phase>({ kind: "learn", index: 0 });
  const [quiz] = useState<StudyQuizQuestion[]>(() => buildStudyQuiz(session.words, session.distractors, defaultRng));
  const [records, setRecords] = useState<AnswerRecord[]>([]);
  const tts = useTts(TTS_LANG);
  const total = session.words.length;
  const steps = total * 2;

  const progress = (done: number) => ({
    current: done,
    total: steps,
    label: PROGRESS_LABEL,
    valueText: `${steps}개 중 ${done}개 완료`,
  });

  const submit = async (all: AnswerRecord[]) => {
    const payload = buildAnswerPayload(session.words, all);
    if (!payload) {
      setPhase({ kind: "submitFailed", retryable: false });
      return;
    }
    setPhase({ kind: "submitting" });
    const response = await submitAnswers(session.sessionId, payload);
    if (response === "error") setPhase({ kind: "submitFailed", retryable: true });
    else if (response.status === "ok" || response.status === "already_submitted") setPhase({ kind: "result" });
    else setPhase({ kind: "submitFailed", retryable: false });
  };

  if (phase.kind === "learn") {
    const word = session.words[phase.index] as StudyWord;
    const isLast = phase.index === total - 1;
    return (
      <StepLayout
        progress={progress(phase.index)}
        backHref={phase.index === 0 ? "/home/" : undefined}
        title="단어 익히기"
        description={`${phase.index + 1} / ${total} · 소리 내어 읽어 보세요`}
        footer={
          <div className="row-2">
            {phase.index > 0 ? (
              <button
                type="button"
                className="btn btn-lg"
                onClick={() => setPhase({ kind: "learn", index: phase.index - 1 })}
              >
                이전
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-brand btn-lg grow"
              onClick={() =>
                setPhase(isLast ? { kind: "quiz", index: 0, picked: null } : { kind: "learn", index: phase.index + 1 })
              }
            >
              {isLast ? "퀴즈 풀기" : "다음 단어"}
            </button>
          </div>
        }
      >
        <StudySettingTag level={session.level} purpose={session.purpose} />
        {phase.index === 0 && session.filledFromDaily ? (
          <p className="notice notice-info" role="status">
            {filledFromDailyNotice(session.purpose)}
          </p>
        ) : null}
        {phase.index === 0 && session.resumed ? (
          <p className="notice notice-info" role="status">
            하던 세트를 처음 카드부터 다시 보여 드려요.
          </p>
        ) : null}
        {phase.index === 0 && total < DAILY_NEW_WORDS ? (
          <p className="notice notice-info" role="status">
            남은 새 단어 {total}개로 진행해요.
          </p>
        ) : null}
        <article className="card word-card" key={word.id}>
          <div className="row row-between">
            <p className="word-card-word" lang="en">
              {word.word}
            </p>
            <button
              type="button"
              className="icon-btn icon-btn-outline"
              aria-label={`${word.word} 듣기`}
              disabled={!tts.available}
              onClick={() => tts.speak(word.word)}
            >
              <SpeakerIcon />
            </button>
          </div>
          <p className="word-card-meaning">{word.meaning}</p>
          <hr className="divider" />
          <div className="row row-between row-nowrap">
            <p className="word-card-example" lang="en">
              {word.example}
            </p>
            <button
              type="button"
              className="icon-btn icon-btn-outline"
              aria-label="예문 듣기"
              disabled={!tts.available}
              onClick={() => tts.speak(word.example)}
            >
              <SpeakerIcon />
            </button>
          </div>
          <p className="muted">{word.exampleTranslation}</p>
          {!tts.available ? <p className="muted small">이 기기에서는 듣기를 쓸 수 없어요.</p> : null}
        </article>
      </StepLayout>
    );
  }

  if (phase.kind === "quiz") {
    const question = quiz[phase.index] as StudyQuizQuestion;
    const picked = phase.picked;
    const isLast = phase.index === quiz.length - 1;
    const correct = picked === question.answer;

    const pick = (choice: string) => {
      if (picked !== null) return;
      const ok = choice === question.answer;
      playFeedback(ok);
      setPhase({ ...phase, picked: choice });
      setRecords((prev) => [...prev, { wordId: question.wordId, correct: ok }]);
    };
    const next = () => {
      if (isLast) void submit(records);
      else setPhase({ kind: "quiz", index: phase.index + 1, picked: null });
    };

    return (
      <StepLayout
        progress={progress(total + phase.index + (picked === null ? 0 : 1))}
        title="뜻을 골라 보세요"
        description={`${phase.index + 1} / ${quiz.length}`}
        footer={
          picked !== null ? (
            <button type="button" className="btn btn-brand btn-block btn-lg" onClick={next} autoFocus>
              {isLast ? "결과 보기" : "다음"}
            </button>
          ) : null
        }
      >
        <StudySettingTag level={session.level} purpose={session.purpose} />
        <p className="quiz-word" lang="en">
          {question.word}
        </p>
        <div className="choice-list" key={question.wordId}>
          {question.choices.map((choice) => {
            let mark: "correct" | "wrong" | null = null;
            if (picked !== null && choice === question.answer) mark = "correct";
            else if (picked === choice) mark = "wrong";
            return (
              <button
                key={choice}
                type="button"
                className={`choice${mark ? ` choice-${mark}` : ""}`}
                disabled={picked !== null}
                aria-pressed={picked === choice}
                onClick={() => pick(choice)}
              >
                <span>{choice}</span>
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
        {picked !== null ? (
          <p className={`result ${correct ? "result-correct" : "result-wrong"}`} role="status">
            {correct ? <CheckIcon /> : <CrossIcon />}
            {correct ? "정답이에요!" : `아쉬워요. 정답은 "${question.answer}"`}
          </p>
        ) : null}
      </StepLayout>
    );
  }

  if (phase.kind === "submitting") return <LoadingScreen label="기록을 저장하는 중…" />;

  if (phase.kind === "submitFailed") {
    return (
      <main className="container center-screen">
        <h1>기록을 저장하지 못했어요</h1>
        <p role="alert" className="notice notice-error">
          {phase.retryable
            ? "인터넷 연결을 확인하고 다시 시도해 주세요. 푼 답은 이 화면에 남아 있어요."
            : "이 세트는 저장할 수 없는 상태예요. 홈에서 새로 시작해 주세요."}
        </p>
        {phase.retryable ? (
          <button type="button" className="btn btn-brand btn-block btn-lg" onClick={() => void submit(records)}>
            다시 저장
          </button>
        ) : null}
        <Link href="/home/" className="btn btn-block btn-lg">
          홈으로
        </Link>
      </main>
    );
  }

  // 결과
  const summary = summarize(records);
  const wrongWords = summary.wrongWordIds
    .map((id) => session.words.find((w) => w.id === id))
    .filter((w): w is StudyWord => w !== undefined);

  return (
    <StepLayout progress={progress(steps)} title="오늘의 학습 완료!">
      <StudySettingTag level={session.level} purpose={session.purpose} />
      <section className="card center" aria-live="polite">
        <p className="score">
          {summary.total}문제 중 <strong>{summary.correct}</strong>개 맞혔어요
        </p>
      </section>
      {wrongWords.length > 0 ? (
        <section className="card">
          <h2>틀린 단어</h2>
          <ul className="wrong-list">
            {wrongWords.map((w) => (
              <li key={w.id}>
                <CrossIcon className="wrong-icon" />
                <span lang="en" className="wrong-word">
                  {w.word}
                </span>
                <span className="muted">{w.meaning}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="result result-correct">
          <CheckIcon /> 모두 맞혔어요!
        </p>
      )}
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
