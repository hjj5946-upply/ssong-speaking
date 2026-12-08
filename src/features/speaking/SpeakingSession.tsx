"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BoltIcon, CheckIcon, CrossIcon, MicIcon, SpeakerIcon } from "@/components/Icons";
import { SETTINGS_ROUTE } from "@/features/app/AppShell";
import { playFeedback, playXpGain, unlockAudio } from "@/features/app/sound";
import { LoadingScreen } from "@/features/auth/components";
import { StepLayout } from "@/features/guest/StepLayout";
import { NewBadgesNotice } from "@/features/badges/NewBadgesNotice";
import { useTts } from "@/features/guest/useTts";
import { InAppBanner } from "@/features/inapp/InAppNotice";
import { StudySettingTag } from "@/features/learn/StudySettingTag";
import { levelLabel, purposeLabel } from "@/lib/onboarding/options";
import { settingsHref } from "@/lib/settings/settings";
import { isSpeakingPass, speakingScore } from "@/lib/speaking/score";
import {
  buildSpeakingPayload,
  capNotice,
  sttErrorGuide,
  type SpeakingAnswer,
  type StartedSpeaking,
  type StartSpeakingResult,
  type SttErrorGuide,
  type SubmittedSpeaking,
  type SpeakingXp,
} from "@/lib/speaking/session";
import { createBrowserSpeechProvider, SpeechError, type SpeechProvider, type SttResult, type SttSession } from "@/lib/speech";
import { startSpeaking, submitSpeaking } from "./api";

const SPEECH_LANG = "en-US";
/** 말하기 시작 후 이 시간이 지나면 스스로 끝낸다(stop). 그 뒤에도 결과가 안 오면 무응답으로 본다 */
const LISTEN_LIMIT_MS = 15_000;
const STOP_GRACE_MS = 3_000;
/** 이 오류가 나면 이 세트는 자동으로 자기 평가로 바꾼다 (마이크·음성 인식을 쓸 수 없음) */
const AUTO_SELF_CODES = new Set(["not-allowed", "service-not-allowed", "not-supported"]);

let provider: SpeechProvider | null = null;
function speech(): SpeechProvider {
  provider ??= createBrowserSpeechProvider();
  return provider;
}

// 세션 시작(서버 선정) → 상태별 화면 → SpeakingRunner. [한 세트 더]는 round 를 올려 다시 시작한다.
export function SpeakingSession() {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<{ round: number; result: StartSpeakingResult | "error" } | null>(null);
  const router = useRouter();

  useEffect(() => {
    let alive = true;
    startSpeaking().then((result) => {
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

  if (result === null || needsSettings) return <LoadingScreen label="연습할 문장을 고르는 중…" />;

  if (result === "error" || result.status === "not_registered" || result.status === "not_authenticated") {
    return (
      <main className="container center-screen">
        <h1>말하기 연습을 시작하지 못했어요</h1>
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
          {levelLabel(result.level)} · {purposeLabel(result.purpose)} 말하기 문장을 아직 넣지 않았어요. 다른 수준이나
          목적으로 바꾸면 바로 시작할 수 있어요.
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
  return (
    <SpeakingRunner key={result.session.sessionId} session={result.session} onAgain={() => setRound((n) => n + 1)} />
  );
}

/** 문장 하나의 화면 기록. best: 가장 잘 맞은 인식 결과(표시용 추정 점수 기준), self: 자기 평가 결과 */
type SentenceRecord = {
  attempts: number;
  best: { transcript: string; score: number } | null;
  self: boolean | null;
};

/** 현재 문장의 말하기 상태 */
type Turn =
  | { kind: "idle" }
  | { kind: "listening" }
  | { kind: "heard"; transcript: string; score: number; passed: boolean }
  | { kind: "error"; guide: SttErrorGuide }
  | { kind: "selfRetry" };

type Phase =
  | { kind: "practice" }
  | { kind: "submitting" }
  | { kind: "submitFailed"; retryable: boolean }
  | { kind: "result"; submitted: SubmittedSpeaking };

const EMPTY_RECORD: SentenceRecord = { attempts: 0, best: null, self: null };

/** 여러 인식 후보 중 정답 문장과 가장 잘 맞는 것 (표시용 추정 점수) */
function bestAlternative(target: string, result: SttResult): { transcript: string; score: number } {
  const candidates = [result.transcript, ...result.alternatives.map((a) => a.transcript)].filter((t) => t.trim());
  let best = { transcript: result.transcript, score: speakingScore(target, result.transcript) };
  for (const transcript of candidates) {
    const score = speakingScore(target, transcript);
    if (score > best.score) best = { transcript, score };
  }
  return best;
}

function toAnswers(session: StartedSpeaking, records: Record<string, SentenceRecord>): Map<string, SpeakingAnswer> {
  const answers = new Map<string, SpeakingAnswer>();
  for (const s of session.sentences) {
    const r = records[s.id];
    if (!r) continue;
    answers.set(
      s.id,
      r.self !== null
        ? { sentenceId: s.id, mode: "self", selfPassed: r.self, attempts: r.attempts }
        : { sentenceId: s.id, mode: "stt", transcript: r.best?.transcript ?? null, attempts: r.attempts },
    );
  }
  return answers;
}

// 한 세트 진행: 문장마다 [듣기](TTS) → [말하기](STT) → 표시용 추정 점수 → 다음. 끝나면 제출(서버 채점) → 결과.
// 음성 인식을 쓸 수 없으면(미지원·권한 거부) 자동으로 자기 평가 모드. 사용자가 직접 바꿀 수도 있다.
function SpeakingRunner({ session, onAgain }: { session: StartedSpeaking; onAgain: () => void }) {
  const total = session.sentences.length;
  const [index, setIndex] = useState(0);
  const [records, setRecords] = useState<Record<string, SentenceRecord>>({});
  const [turn, setTurn] = useState<Turn>({ kind: "idle" });
  const [phase, setPhase] = useState<Phase>({ kind: "practice" });
  const [sttSupported] = useState(() => speech().stt.isSupported());
  // 사용자가 고른 모드(null = 자동: 음성 인식을 쓸 수 있으면 stt)
  const [chosenMode, setChosenMode] = useState<"stt" | "self" | null>(null);
  // 마이크·음성 인식을 쓸 수 없다고 판단한 이유(권한 거부 등). 있으면 이 세트는 자기 평가
  const [blocked, setBlocked] = useState<string | null>(sttSupported ? null : "not-supported");
  const tts = useTts(SPEECH_LANG);
  const listening = useRef<{ token: number; session: SttSession | null }>({ token: 0, session: null });

  const mode: "stt" | "self" = blocked ? "self" : (chosenMode ?? "stt");
  const sentence = session.sentences[index];

  // 화면을 떠나면 듣고 있던 인식을 멈춘다(결과는 버린다)
  useEffect(
    () => () => {
      listening.current.token += 1;
      listening.current.session?.stop();
      listening.current.session = null;
    },
    [],
  );

  const progress = (done: number) => ({
    current: done,
    total,
    label: "말하기 연습 진행도",
    valueText: `${total}문장 중 ${done}문장 완료`,
  });

  const updateRecord = (id: string, change: (r: SentenceRecord) => SentenceRecord) =>
    setRecords((prev) => ({ ...prev, [id]: change(prev[id] ?? EMPTY_RECORD) }));

  const stopListening = () => {
    listening.current.token += 1;
    listening.current.session?.stop();
    listening.current.session = null;
  };

  const submit = async (all: Record<string, SentenceRecord>) => {
    setPhase({ kind: "submitting" });
    const payload = buildSpeakingPayload(session.sentences, toAnswers(session, all));
    const response = await submitSpeaking(session.sessionId, payload);
    if (response === "error") setPhase({ kind: "submitFailed", retryable: true });
    else if (response.status === "ok" || response.status === "already_submitted") {
      if (response.status === "ok" && response.xp.total > 0) playXpGain();
      setPhase({ kind: "result", submitted: response });
    } else setPhase({ kind: "submitFailed", retryable: false });
  };

  const goNext = (all: Record<string, SentenceRecord> = records) => {
    stopListening();
    setTurn({ kind: "idle" });
    if (index + 1 >= total) {
      unlockAudio(); // 결과의 XP 획득음을 위해 터치 안에서 깨워 둔다
      void submit(all);
    } else {
      setIndex(index + 1);
    }
  };

  if (phase.kind === "submitting") return <LoadingScreen label="채점하고 기록하는 중…" />;

  if (phase.kind === "submitFailed") {
    return (
      <main className="container center-screen">
        <h1>기록을 저장하지 못했어요</h1>
        <p role="alert" className="notice notice-error">
          {phase.retryable
            ? "인터넷 연결을 확인하고 다시 시도해 주세요. 연습한 내용은 이 화면에 남아 있어요."
            : "이 세트는 저장할 수 없는 상태예요. 새 세트로 다시 시작해 주세요."}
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
    return <SpeakingResult session={session} submitted={phase.submitted} progress={progress(total)} onAgain={onAgain} />;
  }

  if (!sentence) return <LoadingScreen />;
  const record = records[sentence.id] ?? EMPTY_RECORD;

  // ---- 음성 인식 ----
  const handleError = (code: string, token: number) => {
    if (token !== listening.current.token) return;
    listening.current.session = null;
    if (code === "no-speech" || code === "no-result" || code === "nomatch") {
      updateRecord(sentence.id, (r) => ({ ...r, attempts: r.attempts + 1 }));
    }
    if (AUTO_SELF_CODES.has(code)) {
      setBlocked(code);
      setTurn({ kind: "idle" });
      return;
    }
    setTurn({ kind: "error", guide: sttErrorGuide(code) });
  };

  const startListening = () => {
    unlockAudio(); // 문장별 효과음(비동기)을 위해 터치 안에서 깨워 둔다
    speech().tts.cancel(); // 듣기 재생 중이면 멈춘다(스피커 소리가 인식에 섞이지 않게)
    stopListening();
    const token = listening.current.token;
    let stt: SttSession;
    try {
      // iOS: 반드시 터치 처리 안에서 바로 시작해야 한다
      stt = speech().stt.start({ lang: SPEECH_LANG });
    } catch (error) {
      handleError(error instanceof SpeechError ? error.code : "start-failed", token);
      return;
    }
    listening.current.session = stt;
    setTurn({ kind: "listening" });
    const target = sentence.sentence;
    const id = sentence.id;

    // 일부 기기(iOS PWA 등)는 이벤트 없이 멈춘다: 일정 시간 뒤 스스로 끝내고, 그래도 결과가 없으면 무응답
    let limit: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      limit = setTimeout(() => {
        stt.stop();
        limit = setTimeout(() => reject(new SpeechError("no-response")), STOP_GRACE_MS);
      }, LISTEN_LIMIT_MS);
    });
    Promise.race([stt.result, timeout])
      .then((result) => {
        if (token !== listening.current.token) return;
        listening.current.session = null;
        const heard = bestAlternative(target, result);
        const passed = isSpeakingPass(heard.score);
        playFeedback(passed);
        updateRecord(id, (r) => ({
          ...r,
          attempts: r.attempts + 1,
          best: !r.best || heard.score > r.best.score ? heard : r.best,
        }));
        setTurn({ kind: "heard", transcript: heard.transcript, score: heard.score, passed });
      })
      .catch((error: unknown) => {
        console.warn("음성 인식 실패", error);
        handleError(error instanceof SpeechError ? error.code : "unknown", token);
      })
      .finally(() => clearTimeout(limit));
  };

  const finishListening = () => listening.current.session?.stop();

  // ---- 자기 평가 ----
  const selfDone = () => {
    playFeedback(true);
    const all = { ...records, [sentence.id]: { ...record, attempts: record.attempts + 1, self: true } };
    setRecords(all);
    goNext(all);
  };
  const selfRetry = () => {
    updateRecord(sentence.id, (r) => ({ ...r, attempts: r.attempts + 1 }));
    setTurn({ kind: "selfRetry" });
  };
  const skip = () => {
    // 자기 평가 모드에서 넘기면 "안 됨"으로, 음성 인식 모드에서 넘기면 가장 잘 맞은 시도로 채점된다
    const all = mode === "self" ? { ...records, [sentence.id]: { ...record, self: false } } : records;
    setRecords(all);
    goNext(all);
  };

  const switchMode = (next: "stt" | "self") => {
    stopListening();
    setChosenMode(next);
    setTurn({ kind: "idle" });
    // 음성 인식으로 돌아가면 이 문장의 자기 평가 기록은 지운다
    if (next === "stt") updateRecord(sentence.id, (r) => ({ ...r, self: null }));
  };

  const isLast = index === total - 1;
  const nextLabel = isLast ? "결과 보기" : "다음 문장";

  let footer: React.ReactNode;
  if (mode === "self") {
    footer = (
      <>
        <div className="row-2">
          <button type="button" className="btn btn-lg" onClick={selfRetry}>
            다시 해볼래요
          </button>
          <button type="button" className="btn btn-brand btn-lg grow" onClick={selfDone}>
            <CheckIcon aria-hidden="true" /> 됐어요
          </button>
        </div>
        <button type="button" className="text-btn" onClick={skip}>
          이 문장 넘어가기
        </button>
      </>
    );
  } else if (turn.kind === "listening") {
    footer = (
      <button type="button" className="btn btn-brand btn-block btn-lg" aria-pressed="true" onClick={finishListening}>
        <MicIcon aria-hidden="true" /> 듣는 중… 다 말했으면 누르기
      </button>
    );
  } else if (turn.kind === "heard" && turn.passed) {
    footer = (
      <div className="row-2">
        <button type="button" className="btn btn-lg" onClick={startListening}>
          다시 말하기
        </button>
        <button type="button" className="btn btn-brand btn-lg grow" onClick={() => goNext()} autoFocus>
          {nextLabel}
        </button>
      </div>
    );
  } else if (turn.kind === "heard") {
    footer = (
      <>
        <button type="button" className="btn btn-brand btn-block btn-lg" onClick={startListening}>
          <MicIcon aria-hidden="true" /> 다시 말하기
        </button>
        <button type="button" className="btn btn-block btn-lg" onClick={skip}>
          {isLast ? "이대로 결과 보기" : "이대로 다음 문장"}
        </button>
      </>
    );
  } else {
    footer = (
      <>
        <button type="button" className="btn btn-brand btn-block btn-lg" onClick={startListening}>
          <MicIcon aria-hidden="true" /> {turn.kind === "error" ? "다시 말하기" : "말하기"}
        </button>
        {turn.kind === "error" && turn.guide.switchToSelf ? (
          <button type="button" className="btn btn-block btn-lg" onClick={() => switchMode("self")}>
            스스로 평가하기로 바꾸기
          </button>
        ) : null}
        <button type="button" className="text-btn" onClick={skip}>
          이 문장 넘어가기
        </button>
      </>
    );
  }

  return (
    <StepLayout
      progress={progress(index)}
      backHref={index === 0 ? "/learn/" : undefined}
      title={mode === "self" ? "소리 내어 읽어 보세요" : "듣고 따라 말해 보세요"}
      description={`${index + 1} / ${total}`}
      footer={footer}
    >
      <InAppBanner />
      <StudySettingTag level={session.level} purpose={session.purpose} />
      {index === 0 && session.filledFromDaily ? (
        <p className="notice notice-info" role="status">
          {purposeLabel(session.purpose)} 문장이 아직 적어서 일상 회화 문장을 함께 넣었어요.
        </p>
      ) : null}
      {index === 0 && session.resumed ? (
        <p className="notice notice-info" role="status">
          하던 세트를 처음 문장부터 다시 보여 드려요.
        </p>
      ) : null}
      {index === 0 && session.todaySpeakingXp >= session.dailyCap ? (
        <p className="notice notice-info" role="status">
          오늘 말하기 XP 상한({session.dailyCap} XP)에 닿았어요. 연습과 출석은 그대로 기록돼요.
        </p>
      ) : null}
      {blocked ? (
        <p className="notice notice-info" role="status">
          {blocked === "not-supported"
            ? "이 브라우저에서는 음성 인식을 쓸 수 없어서 스스로 평가하기로 진행해요."
            : "마이크를 쓸 수 없어서 스스로 평가하기로 바꿨어요. 브라우저 설정에서 마이크를 허용하면 다음 세트부터 말하기를 쓸 수 있어요."}
        </p>
      ) : null}

      <article className="card" key={sentence.id}>
        <div className="row row-between row-nowrap">
          <p className="quiz-sentence" lang="en">
            {sentence.sentence}
          </p>
          <button
            type="button"
            className="icon-btn icon-btn-outline"
            aria-label="문장 듣기"
            disabled={!tts.available}
            onClick={() => tts.speak(sentence.sentence)}
          >
            <SpeakerIcon />
          </button>
        </div>
        <p className="quiz-sentence-ko">{sentence.translation}</p>
        {!tts.available ? <p className="muted small">{tts.unavailableText}</p> : null}
      </article>

      {mode === "self" ? (
        <p className="muted center" role="status">
          {turn.kind === "selfRetry"
            ? "한 번 더 들어 보고 소리 내어 읽어 보세요."
            : "소리 내어 읽어 보고 스스로 평가해 주세요."}
        </p>
      ) : null}

      {mode === "stt" && turn.kind === "listening" ? (
        <p className="muted center" role="status">
          듣고 있어요. 문장을 소리 내어 말해 주세요.
        </p>
      ) : null}

      {mode === "stt" && turn.kind === "heard" ? (
        <div className="stack" role="status">
          <p className="muted">
            들린 말: <span lang="en">{turn.transcript || "(알아듣지 못함)"}</span>
          </p>
          <p className={`result ${turn.passed ? "result-correct" : "result-wrong"}`}>
            {turn.passed ? <CheckIcon /> : <CrossIcon />}
            {turn.passed
              ? `통과! 예상 점수 ${turn.score}점`
              : `조금 달라요. 예상 점수 ${turn.score}점 (${session.passScore}점 이상이면 통과)`}
          </p>
          {record.attempts > 1 ? <p className="muted small">이 문장 {record.attempts}번째 시도</p> : null}
        </div>
      ) : null}

      {mode === "stt" && turn.kind === "error" ? (
        <p className="notice notice-error" role="alert">
          {turn.guide.message}
        </p>
      ) : null}

      <div className="center">
        {mode === "stt" ? (
          <button type="button" className="text-btn" onClick={() => switchMode("self")}>
            마이크 없이 스스로 평가하기
          </button>
        ) : !blocked ? (
          <button type="button" className="text-btn" onClick={() => switchMode("stt")}>
            마이크로 말하기로 돌아가기
          </button>
        ) : null}
      </div>
    </StepLayout>
  );
}

// 결과: 통과 수, 획득 XP(서버 기록), 상한 안내, 문장별 결과. 점수는 서버 채점 값이다.
function SpeakingResult({
  session,
  submitted,
  progress,
  onAgain,
}: {
  session: StartedSpeaking;
  submitted: SubmittedSpeaking;
  progress: { current: number; total: number; label: string; valueText: string };
  onAgain: () => void;
}) {
  const notice = capNotice(submitted.xp, submitted.dailyCap);
  return (
    <StepLayout progress={progress} title="말하기 연습 완료!">
      <StudySettingTag level={session.level} purpose={session.purpose} />
      <section className="card center" aria-live="polite">
        <p className="score">
          {submitted.total}문장 중 <strong>{submitted.passed}</strong>문장 통과
        </p>
      </section>
      <NewBadgesNotice syncKey={session.sessionId} />
      <SpeakingXpCard xp={submitted.xp} />
      {notice ? (
        <p className="notice notice-info" role="status">
          {notice}
        </p>
      ) : null}
      <section className="card" aria-labelledby="speaking-results-title">
        <h2 id="speaking-results-title">문장별 결과</h2>
        <ul className="wrong-list">
          {submitted.results.map((r) => (
            <li key={r.sentenceId}>
              {r.passed ? <CheckIcon className="xp-icon" /> : <CrossIcon className="wrong-icon" />}
              <span className="sr-only">{r.passed ? "(통과)" : "(통과 못 함)"}</span>
              <span lang="en" className="wrong-word">
                {r.sentence}
              </span>
              <span className="muted small">
                {r.score === null ? "스스로 평가" : `${r.score}점`} · {r.attempts}번 시도
              </span>
            </li>
          ))}
        </ul>
        <p className="muted small">점수는 음성 인식 결과와 문장을 단어 단위로 비교한 값이에요. 발음 점수는 아니에요.</p>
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

function SpeakingXpCard({ xp }: { xp: SpeakingXp }) {
  return (
    <section className="card xp-earned" aria-labelledby="speaking-xp-title">
      <h2 id="speaking-xp-title" className="xp-earned-title">
        <BoltIcon className="xp-icon" />
        <span>
          이번 세트 <strong>+{xp.total} XP</strong>
        </span>
      </h2>
      <ul className="xp-breakdown">
        <li>
          <span>통과한 문장</span>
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
