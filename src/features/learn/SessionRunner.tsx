"use client";

import Link from "next/link";
import { useState } from "react";
import { BoltIcon, CheckIcon, CrossIcon, SpeakerIcon } from "@/components/Icons";
import { LoadingScreen } from "@/features/auth/components";
import { playFeedback, playXpGain, unlockAudio } from "@/features/app/sound";
import { StepLayout } from "@/features/guest/StepLayout";
import { NewBadgesNotice } from "@/features/badges/NewBadgesNotice";
import { useTts } from "@/features/guest/useTts";
import { DAILY_NEW_WORDS } from "@/lib/learn/config";
import { filledFromDailyNotice, QUIZ_TITLE, splitBlank } from "@/lib/learn/display";
import type { EarnedXp } from "@/lib/gamification/gamification";
import { summarizeSchedule } from "@/lib/learn/schedule";
import {
  buildAnswerPayload,
  knownAnswerIndex,
  type AnswerRecord,
  type QuizQuestion,
  type StartedSession,
  type StudyWord,
  type SubmittedSession,
} from "@/lib/learn/session";
import { StudySettingTag } from "./StudySettingTag";
import { submitAnswers } from "./api";

const TTS_LANG = "en-US";

type Phase =
  | { kind: "learn"; index: number }
  | { kind: "quiz"; index: number; picked: number | null }
  | { kind: "submitting" }
  | { kind: "submitFailed"; retryable: boolean }
  | { kind: "result"; submitted: SubmittedSession };

const TEXT = {
  new: { progress: "오늘의 학습 진행도", done: "오늘의 학습 완료!", exit: "/home/" },
  review: { progress: "복습 진행도", done: "복습 완료!", exit: "/review/" },
} as const;

// 한 세트 진행: (새 단어면) 카드 → 뜻 고르기 → 제출(서버 판정) → 결과.
// - 새 단어: 카드에서 뜻을 이미 봤으므로 고르는 즉시 정오를 보여 준다(표시용). 기록은 서버 판정.
// - 복습: 카드 없이 바로 퀴즈. 정답은 제출 후 서버 응답으로만 알 수 있어 결과 화면에서 보여 준다.
export function SessionRunner({ session, onAgain }: { session: StartedSession; onAgain: () => void }) {
  const isNew = session.kind === "new";
  const [phase, setPhase] = useState<Phase>(
    isNew ? { kind: "learn", index: 0 } : { kind: "quiz", index: 0, picked: null },
  );
  const [records, setRecords] = useState<AnswerRecord[]>([]);
  const tts = useTts(TTS_LANG);
  const text = TEXT[session.kind];
  const cards = session.words.length;
  const questions = session.questions;
  const steps = cards + questions.length;

  const progress = (done: number) => ({
    current: done,
    total: steps,
    label: text.progress,
    valueText: `${steps}개 중 ${done}개 완료`,
  });

  const submit = async (all: AnswerRecord[]) => {
    const payload = buildAnswerPayload(questions, all);
    if (!payload) {
      setPhase({ kind: "submitFailed", retryable: false });
      return;
    }
    setPhase({ kind: "submitting" });
    const response = await submitAnswers(session.sessionId, payload);
    if (response === "error") setPhase({ kind: "submitFailed", retryable: true });
    else if (response.status === "ok" || response.status === "already_submitted") {
      // 새로 저장된 세트만 XP 획득음 (재제출로 받은 저장된 결과에는 내지 않는다)
      if (response.status === "ok" && response.xp && response.xp.total > 0) playXpGain();
      setPhase({ kind: "result", submitted: response });
    } else setPhase({ kind: "submitFailed", retryable: false });
  };

  if (phase.kind === "learn") {
    const word = session.words[phase.index] as StudyWord;
    const isLast = phase.index === cards - 1;
    return (
      <StepLayout
        progress={progress(phase.index)}
        backHref={phase.index === 0 ? "/home/" : undefined}
        title="단어 익히기"
        description={`${phase.index + 1} / ${cards} · 소리 내어 읽어 보세요`}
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
        {phase.index === 0 && cards < DAILY_NEW_WORDS ? (
          <p className="notice notice-info" role="status">
            남은 새 단어 {cards}개로 진행해요.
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
          {!tts.available ? <p className="muted small">{tts.unavailableText}</p> : null}
        </article>
      </StepLayout>
    );
  }

  if (phase.kind === "quiz") {
    const question = questions[phase.index] as QuizQuestion;
    const known = isNew ? knownAnswerIndex(question, session.words) : null;
    const picked = phase.picked;
    const isLast = phase.index === questions.length - 1;
    // 새 단어(정답을 아는 경우)는 한 번 고르면 고정, 복습은 [다음]을 누르기 전까지 바꿀 수 있다
    const locked = known !== null && picked !== null;
    // 단어 고르기·예문 빈칸은 보기가 영어 단어 (발음 듣기 버튼은 두지 않는다: 인앱 브라우저에서 안 되는 경우가 있음)
    const choicesInEnglish = question.type !== "meaning_choice";

    const pick = (choice: number) => {
      if (locked) return;
      if (known !== null) playFeedback(choice === known);
      setPhase({ ...phase, picked: choice });
    };
    const next = () => {
      if (picked === null) return;
      const all = [...records, { wordId: question.wordId, choice: picked }];
      setRecords(all);
      if (isLast) {
        unlockAudio(); // 결과의 XP 획득음을 위해 터치 안에서 깨워 둔다
        void submit(all);
      }
      else setPhase({ kind: "quiz", index: phase.index + 1, picked: null });
    };

    return (
      <StepLayout
        progress={progress(cards + phase.index + (picked === null ? 0 : 1))}
        backHref={!isNew && phase.index === 0 ? text.exit : undefined}
        title={QUIZ_TITLE[question.type]}
        description={`${phase.index + 1} / ${questions.length}`}
        footer={
          picked !== null ? (
            <button type="button" className="btn btn-brand btn-block btn-lg" onClick={next} autoFocus={known !== null}>
              {isLast ? "결과 보기" : "다음"}
            </button>
          ) : null
        }
      >
        <StudySettingTag level={session.level} purpose={session.purpose} />
        {phase.index === 0 && !isNew && session.resumed ? (
          <p className="notice notice-info" role="status">
            하던 복습 세트를 처음부터 다시 보여 드려요.
          </p>
        ) : null}
        <QuizPrompt question={question} />
        <div className="choice-list choice-list-lg" key={question.wordId}>
          {question.choices.map((choice, index) => {
            let mark: "correct" | "wrong" | "selected" | null = null;
            if (known !== null && picked !== null) {
              if (index === known) mark = "correct";
              else if (index === picked) mark = "wrong";
            } else if (index === picked) mark = "selected";
            return (
              <button
                key={choice}
                type="button"
                className={`choice${choicesInEnglish ? " choice-en" : ""}${mark ? ` choice-${mark}` : ""}`}
                disabled={locked}
                aria-pressed={picked === index}
                onClick={() => pick(index)}
              >
                <span lang={choicesInEnglish ? "en" : undefined}>{choice}</span>
                {mark === "selected" ? (
                  <span className="choice-picked" aria-hidden="true">
                    선택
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
        {known !== null && picked !== null ? (
          <p className={`result ${picked === known ? "result-correct" : "result-wrong"}`} role="status">
            {picked === known ? <CheckIcon /> : <CrossIcon />}
            {picked === known ? "정답이에요!" : `아쉬워요. 정답은 "${question.choices[known]}"`}
          </p>
        ) : null}
        {known === null ? <p className="muted small center">정답은 세트를 마치면 한꺼번에 알려 드려요.</p> : null}
      </StepLayout>
    );
  }

  if (phase.kind === "submitting") return <LoadingScreen label="채점하고 기록하는 중…" />;

  if (phase.kind === "submitFailed") {
    return (
      <main className="container center-screen">
        <h1>기록을 저장하지 못했어요</h1>
        <p role="alert" className="notice notice-error">
          {phase.retryable
            ? "인터넷 연결을 확인하고 다시 시도해 주세요. 푼 답은 이 화면에 남아 있어요."
            : "이 세트는 저장할 수 없는 상태예요. 처음 화면에서 새로 시작해 주세요."}
        </p>
        {phase.retryable ? (
          <button
            type="button"
            className="btn btn-brand btn-block btn-lg"
            onClick={() => {
              unlockAudio();
              void submit(records);
            }}
          >
            다시 저장
          </button>
        ) : null}
        <Link href={text.exit} className="btn btn-block btn-lg">
          {isNew ? "홈으로" : "복습 화면으로"}
        </Link>
      </main>
    );
  }

  return (
    <SessionResult
      session={session}
      submitted={phase.submitted}
      progress={progress(steps)}
      title={text.done}
      onAgain={onAgain}
    />
  );
}

// 유형별 문제 내용. 보기 목록·진행·피드백은 SessionRunner 의 공통 구조를 쓴다.
function QuizPrompt({ question }: { question: QuizQuestion }) {
  if (question.type === "meaning_choice") {
    return (
      <p className="quiz-word" lang="en">
        {question.word}
      </p>
    );
  }
  if (question.type === "word_choice") {
    return (
      <div className="quiz-prompt">
        <p className="quiz-prompt-label">이 뜻의 영어 단어는?</p>
        <p className="quiz-meaning">{question.meaning}</p>
      </div>
    );
  }
  return (
    <div className="quiz-prompt card">
      <p className="quiz-sentence" lang="en">
        {splitBlank(question.sentence).map((part, index) =>
          part === null ? (
            <span key={index} className="quiz-blank">
              <span className="sr-only">빈칸</span>
            </span>
          ) : (
            <span key={index}>{part}</span>
          ),
        )}
      </p>
      <p className="quiz-sentence-ko">{question.sentenceTranslation}</p>
    </div>
  );
}

// 결과: 맞힌 수, 다음 복습 예정, 틀린 단어(정답 뜻). 모두 서버 판정 결과로 보여 준다.
function SessionResult({
  session,
  submitted,
  progress,
  title,
  onAgain,
}: {
  session: StartedSession;
  submitted: SubmittedSession;
  progress: { current: number; total: number; label: string; valueText: string };
  title: string;
  onAgain: () => void;
}) {
  const [now] = useState(() => new Date());
  const schedule = summarizeSchedule(submitted.results, now);
  const wrong = submitted.results.filter((r) => !r.correct);
  const questions = new Map(session.questions.map((q) => [q.wordId, q]));

  return (
    <StepLayout progress={progress} title={title}>
      <StudySettingTag level={session.level} purpose={session.purpose} />
      <section className="card center" aria-live="polite">
        <p className="score">
          {submitted.total}문제 중 <strong>{submitted.correct}</strong>개 맞혔어요
        </p>
      </section>
      <NewBadgesNotice syncKey={session.sessionId} />
      {submitted.xp ? <EarnedXpCard xp={submitted.xp} /> : null}
      {schedule.length > 0 ? (
        <section className="card" aria-labelledby="schedule-title">
          <h2 id="schedule-title">다음 복습 예정</h2>
          <ul className="schedule-list">
            {schedule.map((group) => (
              <li key={group.key}>
                <span>{group.label}</span>
                <strong>{group.count}개</strong>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {wrong.length > 0 ? (
        <section className="card">
          <h2>틀린 단어</h2>
          <ul className="wrong-list">
            {wrong.map((r) => {
              const pickedText = r.choice === null ? null : questions.get(r.wordId)?.choices[r.choice];
              return (
                <li key={r.wordId}>
                  <CrossIcon className="wrong-icon" />
                  <span lang="en" className="wrong-word">
                    {r.word}
                  </span>
                  <span>{r.meaning}</span>
                  {pickedText ? <span className="muted small">(내가 고른 답: {pickedText})</span> : null}
                </li>
              );
            })}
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

// 이번 세트로 얻은 XP: "+정답 XP, +보너스, 합계" (서버 기록 값). 색 외에 아이콘·글자로 전달한다
function EarnedXpCard({ xp }: { xp: EarnedXp }) {
  return (
    <section className="card xp-earned" aria-labelledby="xp-earned-title">
      <h2 id="xp-earned-title" className="xp-earned-title">
        <BoltIcon className="xp-icon" />
        <span>
          이번 세트 <strong>+{xp.total} XP</strong>
        </span>
      </h2>
      <ul className="xp-breakdown">
        <li>
          <span>정답</span>
          <strong>+{xp.correct} XP</strong>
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
