"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BoltIcon, CheckIcon, CrossIcon } from "@/components/Icons";
import { SETTINGS_ROUTE } from "@/features/app/AppShell";
import { playFeedback, playXpGain, unlockAudio } from "@/features/app/sound";
import { LoadingScreen } from "@/features/auth/components";
import { StepLayout } from "@/features/guest/StepLayout";
import { NewBadgesNotice } from "@/features/badges/NewBadgesNotice";
import { StudySettingTag } from "@/features/learn/StudySettingTag";
import { levelLabel, purposeLabel } from "@/lib/onboarding/options";
import { settingsHref } from "@/lib/settings/settings";
import {
  SPELLING_MAX_INPUT,
  checkSpellingInput,
  firstUnansweredSpelling,
  missedSpelling,
  spellingCapNotice,
  spellingLengthLabel,
  spellingSlots,
  type FinishedSpelling,
  type SpellingAnswer,
  type SpellingXp,
  type StartSpellingResult,
  type StartedSpelling,
} from "@/lib/spelling/session";
import { answerSpelling, finishSpelling, startSpelling } from "./api";

const EXIT = "/learn/";
const EXIT_LABEL = "학습 탭으로";

// 세션 시작(서버 선정) → 상태별 화면 → SpellingRunner. [한 세트 더]는 round 를 올려 다시 시작한다.
export function SpellingSession() {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<{ round: number; result: StartSpellingResult | "error" } | null>(null);
  const router = useRouter();

  useEffect(() => {
    let alive = true;
    startSpelling().then((result) => {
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

  if (result === null || needsSettings) return <LoadingScreen label="단어를 고르는 중…" />;

  if (result === "error" || result.status === "not_registered" || result.status === "not_authenticated") {
    return (
      <main className="container center-screen">
        <h1>철자 쓰기를 시작하지 못했어요</h1>
        <p role="alert" className="notice notice-error">
          인터넷 연결을 확인하고 다시 시도해 주세요.
        </p>
        <button type="button" className="btn btn-brand btn-block btn-lg" onClick={() => setRound((n) => n + 1)}>
          다시 시도
        </button>
        <Link href={EXIT} className="btn btn-block btn-lg">
          {EXIT_LABEL}
        </Link>
      </main>
    );
  }

  if (result.status === "no_content") {
    return (
      <main className="container center-screen">
        <h1>이 수준의 단어는 준비 중이에요</h1>
        <p className="muted">
          {levelLabel(result.level)} · {purposeLabel(result.purpose)} 단어를 아직 넣지 않았어요. 다른 수준이나 목적으로
          바꾸면 바로 시작할 수 있어요.
        </p>
        <Link href={settingsHref(SETTINGS_ROUTE, "learn")} className="btn btn-brand btn-block btn-lg">
          수준·목적 바꾸기
        </Link>
        <Link href={EXIT} className="btn btn-block btn-lg">
          {EXIT_LABEL}
        </Link>
      </main>
    );
  }

  if (result.status !== "ok") return <LoadingScreen />;
  return (
    <SpellingRunner key={result.session.sessionId} session={result.session} onAgain={() => setRound((n) => n + 1)} />
  );
}

/** 현재 문항의 상태 */
type Turn =
  | { kind: "typing" }
  | { kind: "checking" }
  | { kind: "checked"; answer: SpellingAnswer }
  | { kind: "answerFailed"; message: string };

type Phase =
  | { kind: "practice" }
  | { kind: "finishing" }
  | { kind: "finishFailed"; retryable: boolean }
  | { kind: "stopped"; title: string; message: string }
  | { kind: "result"; finished: FinishedSpelling };

// 한 세트 진행: 단어를 입력하고 [확인](또는 Enter) → 서버 채점 → 정답·오답 표시(색 + 아이콘, 틀리면 정답) → [다음].
// 끝나면 마감(서버 XP) → 결과. 문항마다 서버에 바로 저장되므로 중간에 나갔다 오면 다음 문항부터 이어 한다.
export function SpellingRunner({ session, onAgain }: { session: StartedSpelling; onAgain: () => void }) {
  const total = session.items.length;
  const resumeAt = firstUnansweredSpelling(session.items);
  const [index, setIndex] = useState(resumeAt === -1 ? total : resumeAt);
  const [text, setText] = useState("");
  const [turn, setTurn] = useState<Turn>({ kind: "typing" });
  const [phase, setPhase] = useState<Phase>({ kind: "practice" });
  const busy = useRef(false);

  const progress = (done: number) => ({
    current: done,
    total,
    label: "철자 쓰기 진행도",
    valueText: `${total}단어 중 ${done}단어 완료`,
  });

  const finish = async () => {
    if (busy.current) return;
    busy.current = true;
    setPhase({ kind: "finishing" });
    const response = await finishSpelling(session.sessionId);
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
              ? "인터넷 연결을 확인하고 다시 시도해 주세요. 푼 단어는 이미 저장되어 있어요."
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
        <Link href={EXIT} className="btn btn-block btn-lg">
          {EXIT_LABEL}
        </Link>
      </main>
    );
  }

  if (phase.kind === "result") {
    return <SpellingResult session={session} finished={phase.finished} progress={progress(total)} onAgain={onAgain} />;
  }

  const item = session.items[index];

  // 이어하기로 열었는데 모든 문항에 이미 답한 세트: 바로 결과 보기
  if (!item) {
    return (
      <StepLayout progress={progress(total)} backHref={EXIT} title="모든 단어를 풀었어요">
        <p className="muted">이 세트의 단어를 모두 풀었어요. 결과를 확인해 주세요.</p>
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
  const isLast = index === total - 1;
  const input = checkSpellingInput(text);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy.current || locked || !input.canSubmit) return;
    busy.current = true;
    unlockAudio(); // 채점 응답(비동기) 뒤 효과음을 위해 입력 동작 안에서 깨워 둔다
    setTurn({ kind: "checking" });
    const response = await answerSpelling(session.sessionId, item.ord, input.trimmed);
    busy.current = false;
    if (response === "error") {
      setTurn({ kind: "answerFailed", message: "인터넷 연결을 확인하고 다시 확인을 눌러 주세요." });
      return;
    }
    switch (response.status) {
      case "ok":
      case "already_answered":
        playFeedback(response.correct);
        setTurn({ kind: "checked", answer: { correct: response.correct, word: response.word } });
        return;
      case "invalid_input":
        setTurn({ kind: "answerFailed", message: `영어 단어를 1~${SPELLING_MAX_INPUT}글자로 입력해 주세요.` });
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
    setText("");
    setTurn({ kind: "typing" });
  };

  return (
    <StepLayout
      progress={progress(index + (checked ? 1 : 0))}
      backHref={EXIT}
      title="뜻에 맞는 영어 단어를 써 보세요"
      description={`${index + 1} / ${total}`}
      footer={
        checked ? (
          <button type="button" className="btn btn-brand btn-block btn-lg" onClick={next} autoFocus>
            {isLast ? "결과 보기" : "다음"}
          </button>
        ) : (
          <button
            type="submit"
            form="spelling-form"
            className="btn btn-brand btn-block btn-lg"
            disabled={locked || !input.canSubmit}
          >
            {turn.kind === "checking" ? "확인 중…" : "확인"}
          </button>
        )
      }
    >
      <StudySettingTag level={session.level} purpose={session.purpose} />
      {index === resumeAt && session.level === 0 ? (
        <p className="notice notice-info" role="status">
          처음엔 어려워도 괜찮아요. 틀리면 정답을 바로 보여 드리니, 보고 따라 써 보는 것만으로도 연습이 돼요.
        </p>
      ) : null}
      {index === resumeAt && session.filledFromDaily ? (
        <p className="notice notice-info" role="status">
          {purposeLabel(session.purpose)} 단어가 아직 적어서 일상 회화 단어를 함께 넣었어요.
        </p>
      ) : null}
      {index === resumeAt && session.resumed && resumeAt > 0 ? (
        <p className="notice notice-info" role="status">
          하던 세트를 이어서 보여 드려요. 앞에서 푼 {resumeAt}단어는 저장되어 있어요.
        </p>
      ) : null}
      {index === resumeAt && session.todayXp >= session.dailyCap ? (
        <p className="notice notice-info" role="status">
          오늘 철자 쓰기 XP 상한({session.dailyCap} XP)에 닿았어요. 푼 기록과 출석은 그대로 남아요.
        </p>
      ) : null}

      <section className="quiz-prompt card" aria-label="문제">
        <p className="quiz-prompt-label">이 뜻의 영어 단어는?</p>
        <p className="quiz-meaning">{item.meaning}</p>
        <SpellingSlots text={text} length={item.length} state={checked} />
        <p className="muted small">{checked ? `${item.length}글자` : spellingLengthLabel(text, item.length)}</p>
      </section>

      <form id="spelling-form" className="field" onSubmit={(e) => void submit(e)} key={item.ord}>
        <label htmlFor="spelling-input">영어로 입력</label>
        <input
          id="spelling-input"
          className="input spelling-input"
          type="text"
          lang="en"
          inputMode="text"
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={SPELLING_MAX_INPUT + 1}
          value={text}
          readOnly={locked}
          aria-describedby="spelling-help"
          aria-invalid={input.hint === "too_long" ? true : undefined}
          autoFocus
          onChange={(e) => {
            setText(e.target.value);
            if (turn.kind === "answerFailed") setTurn({ kind: "typing" });
          }}
        />
        <p id="spelling-help" className="muted small">
          {input.hint === "hangul"
            ? "한글이 입력됐어요. 키보드를 영어로 바꿔 주세요."
            : input.hint === "too_long"
              ? `${SPELLING_MAX_INPUT}글자까지 입력할 수 있어요.`
              : "영어 키보드로 입력하고 Enter 또는 [확인]을 눌러요. 대소문자는 상관없어요."}
        </p>
      </form>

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
          {checked.correct ? null : (
            <article className="card">
              <p className="quiz-sentence" lang="en">
                {checked.word}
              </p>
              <p className="quiz-sentence-ko">{item.meaning}</p>
            </article>
          )}
        </div>
      ) : null}
    </StepLayout>
  );
}

// 밑줄 칸: 정답 글자 수만큼 입력한 글자를 채운다. 답한 뒤에는 정오에 따라 색(+ 아래 결과 아이콘)으로 표시한다
function SpellingSlots({ text, length, state }: { text: string; length: number; state: SpellingAnswer | null }) {
  const slots = spellingSlots(text, length);
  const mark = state ? (state.correct ? " spelling-slots-correct" : " spelling-slots-wrong") : "";
  return (
    <p className={`spelling-slots${mark}`} lang="en" aria-hidden="true">
      {slots.map((ch, i) => (
        <span key={i} className="spelling-slot">
          {ch}
        </span>
      ))}
    </p>
  );
}

// 결과: 정답 수, 획득 XP(서버 기록), 상한 안내, 틀린 단어는 정답과 뜻으로 복기
function SpellingResult({
  session,
  finished,
  progress,
  onAgain,
}: {
  session: StartedSpelling;
  finished: FinishedSpelling;
  progress: { current: number; total: number; label: string; valueText: string };
  onAgain: () => void;
}) {
  const notice = spellingCapNotice(finished.xp, finished.dailyCap);
  const missed = missedSpelling(finished.results);
  return (
    <StepLayout progress={progress} title="철자 쓰기 완료!">
      <StudySettingTag level={session.level} purpose={session.purpose} />
      <section className="card center" aria-live="polite">
        <p className="score">
          {finished.total}단어 중 <strong>{finished.correct}</strong>단어 정답
        </p>
      </section>
      <NewBadgesNotice syncKey={session.sessionId} />
      <SpellingXpCard xp={finished.xp} />
      {notice ? (
        <p className="notice notice-info" role="status">
          {notice}
        </p>
      ) : null}
      {!finished.completed ? (
        <p className="notice notice-info" role="status">
          풀지 않은 단어가 있어서 세트 완료 보너스는 받지 못했어요.
        </p>
      ) : null}
      {missed.length > 0 ? (
        <section className="card" aria-labelledby="spelling-missed-title">
          <h2 id="spelling-missed-title">다시 볼 단어</h2>
          <p className="muted small">정답 철자를 한 번 더 눈으로 따라가 보세요.</p>
          <ul className="wrong-list">
            {missed.map((r) => (
              <li key={r.ord}>
                <CrossIcon className="wrong-icon" />
                <span className="sr-only">{r.answered ? "(오답)" : "(풀지 않음)"}</span>
                <span lang="en" className="wrong-word">
                  {r.word}
                </span>
                <span className="muted small">
                  {r.meaning}
                  {r.answered ? "" : " · 풀지 않음"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="result result-correct" role="status">
          <CheckIcon />
          모든 단어를 맞혔어요!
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

function SpellingXpCard({ xp }: { xp: SpellingXp }) {
  return (
    <section className="card xp-earned" aria-labelledby="spelling-xp-title">
      <h2 id="spelling-xp-title" className="xp-earned-title">
        <BoltIcon className="xp-icon" />
        <span>
          이번 세트 <strong>+{xp.total} XP</strong>
        </span>
      </h2>
      <ul className="xp-breakdown">
        <li>
          <span>맞힌 단어</span>
          <strong>+{xp.word} XP</strong>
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

