// 음성 기능의 공통 인터페이스.
// 지금은 브라우저 내장 구현만 있고, 나중에 유료 음성 API 구현으로 교체할 수 있다.

export class SpeechError extends Error {
  readonly code: string;

  constructor(code: string, message?: string) {
    super(message ?? code);
    this.name = "SpeechError";
    this.code = code;
  }
}

export interface SttAlternative {
  transcript: string;
  confidence: number;
}

export interface SttResult {
  transcript: string;
  /** 0~1. 브라우저가 주지 않으면 null */
  confidence: number | null;
  alternatives: SttAlternative[];
}

export type SttEventName =
  | "start"
  | "audiostart"
  | "soundstart"
  | "speechstart"
  | "speechend"
  | "soundend"
  | "audioend"
  | "result"
  | "nomatch"
  | "error"
  | "end";

export interface SttEvent {
  /** 인식 시작 호출 후 경과 시간(ms) */
  at: number;
  name: SttEventName;
  detail?: string;
}

export interface SttOptions {
  lang: string;
  onEvent?: (event: SttEvent) => void;
}

export interface SttSession {
  /** 말하기를 끝내고 결과를 받는다 */
  stop(): void;
  /** 결과. 실패하면 SpeechError 로 거부된다 */
  result: Promise<SttResult>;
}

export interface TtsVoiceInfo {
  name: string;
  lang: string;
}

export interface SpeechProvider {
  tts: {
    isSupported(): boolean;
    speak(text: string, lang: string): Promise<void>;
    cancel(): void;
    listVoices(): TtsVoiceInfo[];
  };
  stt: {
    isSupported(): boolean;
    /** 반드시 사용자 클릭/터치 이벤트 안에서 호출해야 한다 (iOS 요구사항) */
    start(options: SttOptions): SttSession;
  };
}
