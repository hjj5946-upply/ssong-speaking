import {
  SpeechError,
  type SpeechProvider,
  type SttEventName,
  type SttResult,
  type SttSession,
  type TtsVoiceInfo,
} from "./types";

// 브라우저 음성 인식 객체의 최소 모양 (TS 기본 타입에 없어서 직접 정의)
interface RecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}
interface RecognitionResultLike {
  length: number;
  [index: number]: RecognitionAlternativeLike;
}
interface RecognitionResultEventLike {
  results: { length: number; [index: number]: RecognitionResultLike };
}
interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onsoundstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onsoundend: (() => void) | null;
  onaudioend: (() => void) | null;
  onnomatch: (() => void) | null;
  onresult: ((event: RecognitionResultEventLike) => void) | null;
  onerror: ((event: { error?: string; message?: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => RecognitionLike;

interface RecognitionWindow {
  SpeechRecognition?: RecognitionCtor;
  webkitSpeechRecognition?: RecognitionCtor;
}

export type RecognitionCtorName = "SpeechRecognition" | "webkitSpeechRecognition" | "none";

function recognitionWindow(): RecognitionWindow | null {
  if (typeof window === "undefined") return null;
  return window as unknown as RecognitionWindow;
}

export function getRecognitionCtorName(): RecognitionCtorName {
  const w = recognitionWindow();
  if (w?.SpeechRecognition) return "SpeechRecognition";
  if (w?.webkitSpeechRecognition) return "webkitSpeechRecognition";
  return "none";
}

function getRecognitionCtor(): RecognitionCtor | null {
  const w = recognitionWindow();
  return w?.SpeechRecognition ?? w?.webkitSpeechRecognition ?? null;
}

/** speak 후 이 시간 안에 시작(onstart) 또는 끝(onend) 이벤트가 없으면 실패(no-response)로 본다 */
export const TTS_START_TIMEOUT_MS = 3000;

function ttsSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

function normalizeLang(lang: string): string {
  return lang.replace("_", "-").toLowerCase();
}

export function createBrowserSpeechProvider(): SpeechProvider {
  return {
    tts: {
      isSupported: ttsSupported,

      listVoices(): TtsVoiceInfo[] {
        if (!ttsSupported()) return [];
        return window.speechSynthesis.getVoices().map((v) => ({ name: v.name, lang: v.lang }));
      },

      cancel() {
        if (ttsSupported()) window.speechSynthesis.cancel();
      },

      speak(text, lang) {
        if (!ttsSupported()) {
          return Promise.reject(new SpeechError("not-supported", "이 브라우저는 음성 재생을 지원하지 않아요"));
        }
        const synth = window.speechSynthesis;
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang;
        const wanted = normalizeLang(lang);
        const voice =
          synth.getVoices().find((v) => normalizeLang(v.lang) === wanted) ??
          synth.getVoices().find((v) => normalizeLang(v.lang).startsWith(wanted.slice(0, 2)));
        if (voice) utterance.voice = voice;

        return new Promise<void>((resolve, reject) => {
          let settled = false;
          const settle = (done: () => void) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            done();
          };
          // API 는 있지만 아무 반응이 없는 환경(일부 인앱 웹뷰 등): 시작·끝 이벤트가 제때 오지 않으면 실패로 본다
          const timer = setTimeout(() => {
            settle(() => reject(new SpeechError("no-response", "음성 재생이 시작되지 않았어요")));
            synth.cancel();
          }, TTS_START_TIMEOUT_MS);
          utterance.onstart = () => clearTimeout(timer);
          utterance.onend = () => settle(resolve);
          utterance.onerror = (event) => {
            // cancel() 로 끊은 경우는 오류로 보지 않는다
            if (event.error === "canceled" || event.error === "interrupted") settle(resolve);
            else settle(() => reject(new SpeechError(event.error || "tts-error")));
          };
          synth.speak(utterance);
        });
      },
    },

    stt: {
      isSupported: () => getRecognitionCtor() !== null,

      start({ lang, onEvent }): SttSession {
        const Ctor = getRecognitionCtor();
        if (!Ctor) {
          throw new SpeechError("not-supported", "이 브라우저는 음성 인식을 지원하지 않아요");
        }

        const startedAt = Date.now();
        const emit = (name: SttEventName, detail?: string) =>
          onEvent?.({ at: Date.now() - startedAt, name, detail });

        const recognition = new Ctor();
        recognition.lang = lang;
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.maxAlternatives = 3;

        let latest: SttResult | null = null;
        let settled = false;
        let resolveResult!: (value: SttResult) => void;
        let rejectResult!: (reason: SpeechError) => void;
        const result = new Promise<SttResult>((resolve, reject) => {
          resolveResult = resolve;
          rejectResult = reject;
        });
        const settleOk = (value: SttResult) => {
          if (settled) return;
          settled = true;
          resolveResult(value);
        };
        const settleFail = (error: SpeechError) => {
          if (settled) return;
          settled = true;
          rejectResult(error);
        };

        recognition.onstart = () => emit("start");
        recognition.onaudiostart = () => emit("audiostart");
        recognition.onsoundstart = () => emit("soundstart");
        recognition.onspeechstart = () => emit("speechstart");
        recognition.onspeechend = () => emit("speechend");
        recognition.onsoundend = () => emit("soundend");
        recognition.onaudioend = () => emit("audioend");
        recognition.onnomatch = () => emit("nomatch");

        recognition.onresult = (event) => {
          const first = event.results[0];
          const best = first?.[0];
          if (!first || !best) return;
          const alternatives = Array.from({ length: first.length }, (_, i) => {
            const alt = first[i] as RecognitionAlternativeLike;
            return { transcript: alt.transcript, confidence: alt.confidence };
          });
          latest = {
            transcript: best.transcript,
            confidence: Number.isFinite(best.confidence) && best.confidence > 0 ? best.confidence : null,
            alternatives,
          };
          emit("result", best.transcript);
        };

        recognition.onerror = (event) => {
          const code = event.error ?? "unknown";
          emit("error", event.message ? `${code}: ${event.message}` : code);
          settleFail(new SpeechError(code, event.message));
        };

        recognition.onend = () => {
          emit("end");
          if (latest) settleOk(latest);
          else settleFail(new SpeechError("no-result", "인식된 결과가 없어요"));
        };

        try {
          recognition.start();
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          throw new SpeechError("start-failed", message);
        }

        return {
          stop: () => recognition.stop(),
          result,
        };
      },
    },
  };
}
