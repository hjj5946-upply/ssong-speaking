"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CrossIcon, MicIcon, SpeakerIcon } from "@/components/Icons";
import { audioContextStateNow, checkAudioContext } from "@/features/app/sound";
import { compareSentences, type SentenceComparison } from "@/lib/similarity";
import {
  SpeechError,
  collectDiagnostics,
  createBrowserSpeechProvider,
  formatReport,
  type AttemptRecord,
  type Diagnostics,
  type SttEvent,
  type SttSession,
  type TtsRecord,
} from "@/lib/speech";

const LANG = "en-US";

const SAMPLE_SENTENCES = [
  "Hello, nice to meet you.",
  "Could you tell me the way to the station?",
  "I would like a cup of coffee, please.",
  "What time does the meeting start tomorrow?",
  "I've been studying English for three months.",
];

const ERROR_GUIDE: Record<string, string> = {
  "not-allowed": "마이크 사용이 허용되지 않았어요. 브라우저(또는 기기) 설정에서 이 사이트의 마이크를 허용해 주세요.",
  "service-not-allowed":
    "이 환경에서는 음성 인식 서비스를 쓸 수 없어요. 아이폰이라면 설정에서 Siri 및 받아쓰기가 켜져 있는지 확인해 주세요.",
  "no-speech": "말소리가 들리지 않았어요. 마이크에 조금 더 가까이 대고 다시 말해 주세요.",
  "audio-capture": "마이크를 찾을 수 없어요. 마이크가 연결되어 있고 다른 앱이 쓰고 있지 않은지 확인해 주세요.",
  network: "네트워크 오류예요. 음성 인식은 인터넷 연결이 필요할 수 있어요.",
  aborted: "인식이 중단되었어요.",
  "language-not-supported": "이 환경은 영어(en-US) 음성 인식을 지원하지 않아요.",
  "not-supported": "이 브라우저는 음성 인식을 지원하지 않아요.",
  "no-result": "인식된 결과가 없어요. 다시 말해 주세요.",
  "start-failed": "인식을 시작하지 못했어요.",
};

const provider = createBrowserSpeechProvider();

type Phase = "idle" | "speaking" | "listening";

function errorMessage(code: string): string {
  return ERROR_GUIDE[code] ?? `알 수 없는 오류예요 (${code}). 아래 진단 결과를 복사해 공유해 주세요.`;
}

export function SpeechLab() {
  const [sentenceIndex, setSentenceIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const [ttsRecords, setTtsRecords] = useState<TtsRecord[]>([]);
  const [liveEvents, setLiveEvents] = useState<SttEvent[]>([]);
  const [comparison, setComparison] = useState<SentenceComparison | null>(null);
  const [lastTranscript, setLastTranscript] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<Diagnostics | null>(null);
  const [reportText, setReportText] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);

  const sessionRef = useRef<SttSession | null>(null);
  const attemptCounter = useRef(0);

  const sentence = SAMPLE_SENTENCES[sentenceIndex] ?? SAMPLE_SENTENCES[0] ?? "";

  useEffect(() => {
    let alive = true;
    collectDiagnostics(provider, audioContextStateNow()).then((result) => {
      if (alive) setDiagnostics(result);
    });
    return () => {
      alive = false;
    };
  }, []);

  const refreshDiagnostics = async () => {
    // 터치 안에서 효과음용 AudioContext 를 깨워 실제 상태를 함께 모은다
    const audioState = await checkAudioContext();
    setDiagnostics(await collectDiagnostics(provider, audioState));
  };

  const resetResult = () => {
    setComparison(null);
    setLastTranscript(null);
    setLastError(null);
    setLiveEvents([]);
  };

  const handleSpeak = async () => {
    if (phase !== "idle") return;
    setPhase("speaking");
    const startedAt = Date.now();
    let outcome = "재생 완료";
    try {
      await provider.tts.speak(sentence, LANG);
    } catch (error) {
      outcome = error instanceof SpeechError ? `오류: ${error.code}` : "오류: unknown";
    } finally {
      setTtsRecords((prev) => [...prev, { sentence, outcome, ms: Date.now() - startedAt }].slice(-10));
      setPhase("idle");
    }
  };

  const handleListen = async () => {
    if (phase === "listening") {
      sessionRef.current?.stop();
      return;
    }
    if (phase !== "idle") return;

    provider.tts.cancel();
    resetResult();
    attemptCounter.current += 1;
    const id = attemptCounter.current;
    const events: SttEvent[] = [];
    const targetSentence = sentence;

    let session: SttSession;
    try {
      // 클릭 이벤트 안에서 동기적으로 시작해야 iOS 에서 동작한다
      session = provider.stt.start({
        lang: LANG,
        onEvent: (event) => {
          events.push(event);
          setLiveEvents([...events]);
        },
      });
    } catch (error) {
      const code = error instanceof SpeechError ? error.code : "start-failed";
      setLastError(code);
      setAttempts((prev) =>
        [...prev, { id, sentence: targetSentence, transcript: null, confidence: null, scorePercent: null, errorCode: code, events }].slice(-10),
      );
      return;
    }

    sessionRef.current = session;
    setPhase("listening");

    try {
      const result = await session.result;
      const compared = compareSentences(targetSentence, result.transcript);
      setComparison(compared);
      setLastTranscript(result.transcript);
      setAttempts((prev) =>
        [
          ...prev,
          {
            id,
            sentence: targetSentence,
            transcript: result.transcript,
            confidence: result.confidence,
            scorePercent: Math.round(compared.score * 100),
            errorCode: null,
            events,
          },
        ].slice(-10),
      );
    } catch (error) {
      const code = error instanceof SpeechError ? error.code : "unknown";
      setLastError(code);
      setAttempts((prev) =>
        [...prev, { id, sentence: targetSentence, transcript: null, confidence: null, scorePercent: null, errorCode: code, events }].slice(-10),
      );
    } finally {
      sessionRef.current = null;
      setPhase("idle");
    }
  };

  const handleCopy = async () => {
    const text = formatReport(diagnostics, attempts, ttsRecords);
    setReportText(text);
    try {
      await navigator.clipboard.writeText(text);
      setCopyMessage("복사했어요. docs/m0-test-report.md 에 붙여 넣어 주세요.");
    } catch {
      setCopyMessage("자동 복사가 막혀 있어요. 아래 텍스트를 길게 눌러 직접 복사해 주세요.");
    }
  };

  const statusText =
    phase === "speaking" ? "문장을 읽어 주는 중이에요…" : phase === "listening" ? "듣고 있어요. 문장을 말해 보세요…" : "준비됐어요.";

  return (
    <main className="container">
      <header>
        <h1>음성 실험실</h1>
        <p className="muted">M0 실기기 테스트용 페이지예요. 영어(en-US)로 듣기와 말하기 인식을 확인합니다.</p>
      </header>

      <section className="card" aria-labelledby="sentence-title">
        <h2 id="sentence-title">1. 문장 고르기</h2>
        <label className="muted" htmlFor="sentence-select">
          연습할 문장
        </label>
        <select
          id="sentence-select"
          value={sentenceIndex}
          disabled={phase !== "idle"}
          onChange={(event) => {
            setSentenceIndex(Number(event.target.value));
            resetResult();
          }}
        >
          {SAMPLE_SENTENCES.map((text, index) => (
            <option key={text} value={index}>
              {index + 1}. {text}
            </option>
          ))}
        </select>
        <p className="sentence" lang="en">
          {sentence}
        </p>
      </section>

      <section className="card" aria-labelledby="try-title">
        <h2 id="try-title">2. 듣고 말해 보기</h2>
        <div className="row">
          <button type="button" className="btn" onClick={handleSpeak} disabled={phase !== "idle"}>
            <SpeakerIcon /> 듣기
          </button>
          <button
            type="button"
            className="btn btn-brand"
            onClick={handleListen}
            aria-pressed={phase === "listening"}
            disabled={phase === "speaking"}
          >
            <MicIcon /> {phase === "listening" ? "말하기 끝" : "말하기 시작"}
          </button>
        </div>
        <p className="muted" role="status" aria-live="polite">
          {statusText}
        </p>

        {lastError && (
          <div className="result result-wrong" role="alert">
            <CrossIcon /> <span>{errorMessage(lastError)}</span>
          </div>
        )}

        {comparison && lastTranscript !== null && (
          <div className="stack">
            <p>
              <span className="muted">인식 결과: </span>
              <strong lang="en">{lastTranscript}</strong>
            </p>
            <div className={`result ${comparison.score >= 0.7 ? "result-correct" : "result-wrong"}`}>
              {comparison.score >= 0.7 ? <CheckIcon /> : <CrossIcon />}
              일치율 {Math.round(comparison.score * 100)}% ({comparison.matchedCount}/{comparison.reference.length} 단어)
            </div>
            <div className="words" aria-label="단어별 일치 여부">
              {comparison.reference.map((item, index) => (
                <span key={`${item.word}-${index}`} className={`word ${item.matched ? "word-ok" : "word-miss"}`}>
                  {item.matched ? <CheckIcon width={14} height={14} /> : <CrossIcon width={14} height={14} />}
                  {item.word}
                  <span className="sr-only">{item.matched ? " 일치" : " 불일치"}</span>
                </span>
              ))}
            </div>
            {comparison.extraWords.length > 0 && (
              <p className="muted small">덧붙여 들린 단어: {comparison.extraWords.join(", ")}</p>
            )}
          </div>
        )}

        {liveEvents.length > 0 && (
          <details>
            <summary>이벤트 타임라인 ({liveEvents.length})</summary>
            <ol className="timeline">
              {liveEvents.map((event, index) => (
                <li key={`${event.name}-${index}`}>
                  {event.at}ms · {event.name}
                  {event.detail ? ` (${event.detail})` : ""}
                </li>
              ))}
            </ol>
          </details>
        )}
      </section>

      <section className="card" aria-labelledby="diag-title">
        <div className="row row-between">
          <h2 id="diag-title">3. 진단 정보</h2>
          <button type="button" className="btn" onClick={refreshDiagnostics}>
            새로고침
          </button>
        </div>
        {diagnostics ? (
          <dl className="kv">
            <dt>실행 모드</dt>
            <dd>
              <strong>{diagnostics.runMode}</strong>
            </dd>
            <dt>인앱 여부</dt>
            <dd>{diagnostics.inApp ? "카카오톡 인앱 브라우저" : "아니오"}</dd>
            <dt>AudioContext 상태</dt>
            <dd>{diagnostics.audioContextState}</dd>
            <dt>음성 인식</dt>
            <dd>{diagnostics.sttSupported ? `지원 (${diagnostics.sttCtor})` : "미지원"}</dd>
            <dt>음성 재생</dt>
            <dd>
              {diagnostics.ttsSupported ? `지원 · 영어 음성 ${diagnostics.enVoiceCount}개` : "미지원"}
            </dd>
            <dt>마이크 권한</dt>
            <dd>{diagnostics.micPermission}</dd>
            <dt>HTTPS</dt>
            <dd>{diagnostics.secureContext ? "예" : "아니오 (마이크 사용 불가)"}</dd>
            <dt>User-Agent</dt>
            <dd>{diagnostics.userAgent}</dd>
          </dl>
        ) : (
          <p className="muted">진단 정보를 모으는 중이에요…</p>
        )}
      </section>

      <section className="card" aria-labelledby="report-title">
        <h2 id="report-title">4. 결과 공유하기</h2>
        <p className="muted">
          테스트를 마친 뒤 아래 버튼으로 진단 결과를 복사해 docs/m0-test-report.md 에 붙여 넣고, 기획 대화에도 공유해 주세요.
        </p>
        <button type="button" className="btn btn-brand" onClick={handleCopy}>
          진단 결과 복사
        </button>
        {copyMessage && (
          <p className="muted" role="status" aria-live="polite">
            {copyMessage}
          </p>
        )}
        {reportText && (
          <textarea readOnly value={reportText} aria-label="복사용 진단 결과" onFocus={(event) => event.currentTarget.select()} />
        )}
      </section>
    </main>
  );
}
