"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckIcon, CrossIcon, SpeakerIcon } from "@/components/Icons";
import { useAuth } from "@/features/auth/AuthProvider";
import { KakaoLoginButton, LoadingScreen } from "@/features/auth/components";
import { buildTasteQuiz, type TasteQuizQuestion, type TasteSet, type TasteWord } from "@/lib/taste/content";
import { defaultRng } from "@/lib/random";
import { GUEST_ROUTES, STEP_COUNT } from "./routes";
import { PROGRESS_LABEL, progressOf } from "./steps";
import { StepLayout } from "./StepLayout";
import { updateGuestState } from "./storage";
import { loadTasteSet } from "./tasteContent";
import { useGuestGate } from "./useGuestGate";
import { useTts } from "./useTts";

const TTS_LANG = "en-US";

// 맛보기 이후 로그인 유도 (결과 화면, 이미 마친 경우 공통)
export function GuestLoginCta({ showLater = true }: { showLater?: boolean }) {
  const { state } = useAuth();
  const misconfigured = state.status === "misconfigured";
  return (
    <div className="stack">
      <p className="muted center">진행 상황을 저장하고 이어서 배우려면 카카오로 계속해 주세요.</p>
      {misconfigured ? (
        <p role="alert" className="notice notice-error">
          로그인 설정이 아직 준비되지 않았어요.
        </p>
      ) : null}
      <KakaoLoginButton label="카카오로 계속하기" disabled={misconfigured} />
      {showLater ? (
        <Link href={GUEST_ROUTES.done} className="btn btn-block btn-lg">
          나중에 할게요
        </Link>
      ) : null}
    </div>
  );
}

export function Taste() {
  const gate = useGuestGate("taste");
  // 이번 화면에서 방금 끝냈는가 (새로 들어온 경우와 구분)
  const [finishedNow, setFinishedNow] = useState(false);

  if (!gate.ready) return <LoadingScreen />;
  const { lang, purpose, level, tasteDone } = gate.guest;

  if (tasteDone && !finishedNow) {
    return (
      <StepLayout
        progress={progressOf("taste")}
        title="맛보기를 이미 마쳤어요"
        description="계속 배우려면 로그인이 필요해요. 고른 언어·목적·수준은 그대로 이어져요."
      >
        <GuestLoginCta />
      </StepLayout>
    );
  }

  const set = lang && purpose && level !== null ? loadTasteSet(lang, purpose, level) : null;
  if (!set) {
    return (
      <StepLayout
        progress={progressOf("taste")}
        backHref={GUEST_ROUTES.level}
        title="이 수준의 맛보기를 준비 중이에요"
        description="다른 수준을 고르거나, 로그인해서 먼저 자리를 잡아 두세요."
        footer={
          <Link href={GUEST_ROUTES.level} className="btn btn-brand btn-block btn-lg">
            수준 다시 고르기
          </Link>
        }
      >
        <GuestLoginCta showLater={false} />
      </StepLayout>
    );
  }

  return (
    <TasteRunner
      set={set}
      onFinish={() => {
        setFinishedNow(true);
        updateGuestState({ tasteDone: true });
      }}
    />
  );
}

type Phase =
  | { kind: "learn"; index: number }
  | { kind: "quiz"; index: number; picked: string | null }
  | { kind: "result" };

type QuizRecord = { wordId: string; correct: boolean };

function TasteRunner({ set, onFinish }: { set: TasteSet; onFinish: () => void }) {
  const [phase, setPhase] = useState<Phase>({ kind: "learn", index: 0 });
  const [quiz] = useState<TasteQuizQuestion[]>(() => buildTasteQuiz(set.words, defaultRng));
  const [records, setRecords] = useState<QuizRecord[]>([]);
  const tts = useTts(TTS_LANG);
  const total = set.words.length;

  // 맛보기 단계 안에서의 진행 (카드 5 + 퀴즈 5)
  const tasteProgress = (done: number) => ({
    current: STEP_COUNT - 1 + done / (total * 2),
    total: STEP_COUNT,
    label: PROGRESS_LABEL,
    valueText: `맛보기 ${total * 2}개 중 ${done}개 완료`,
  });

  if (phase.kind === "learn") {
    const word = set.words[phase.index] as TasteWord;
    const isLast = phase.index === total - 1;
    return (
      <StepLayout
        progress={tasteProgress(phase.index)}
        backHref={phase.index === 0 ? GUEST_ROUTES.level : undefined}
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
              onClick={() => setPhase(isLast ? { kind: "quiz", index: 0, picked: null } : { kind: "learn", index: phase.index + 1 })}
            >
              {isLast ? "퀴즈 풀기" : "다음 단어"}
            </button>
          </div>
        }
      >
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
    const question = quiz[phase.index] as TasteQuizQuestion;
    const picked = phase.picked;
    const isLast = phase.index === quiz.length - 1;
    const correct = picked === question.answer;

    const pick = (choice: string) => {
      if (picked !== null) return;
      setPhase({ ...phase, picked: choice });
      setRecords((prev) => [...prev, { wordId: question.wordId, correct: choice === question.answer }]);
    };
    const next = () => {
      if (isLast) {
        onFinish();
        setPhase({ kind: "result" });
      } else {
        setPhase({ kind: "quiz", index: phase.index + 1, picked: null });
      }
    };

    return (
      <StepLayout
        progress={tasteProgress(total + phase.index + (picked === null ? 0 : 1))}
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

  // 결과
  const correctCount = records.filter((r) => r.correct).length;
  const wrongWords = records
    .filter((r) => !r.correct)
    .map((r) => set.words.find((w) => w.id === r.wordId))
    .filter((w): w is TasteWord => w !== undefined);

  return (
    <StepLayout progress={tasteProgress(total * 2)} title="맛보기 완료!">
      <section className="card center" aria-live="polite">
        <p className="score">
          {quiz.length}문제 중 <strong>{correctCount}</strong>개 맞혔어요
        </p>
      </section>
      {wrongWords.length > 0 ? (
        <section className="card">
          <h2>다시 볼 단어</h2>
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
      <GuestLoginCta />
    </StepLayout>
  );
}
