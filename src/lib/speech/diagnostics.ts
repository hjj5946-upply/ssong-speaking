import { BASE_PATH } from "@/lib/basePath";
import { isKakaoInApp } from "@/lib/inapp";
import { getRecognitionCtorName, type RecognitionCtorName } from "./browser";
import type { SpeechProvider } from "./types";

export interface Diagnostics {
  collectedAt: string;
  userAgent: string;
  language: string;
  secureContext: boolean;
  /** 화면표시 모드가 standalone 이거나 iOS 의 navigator.standalone 이 true 면 "설치 모드" */
  runMode: "홈 화면 설치 모드" | "브라우저 탭";
  /** 카카오톡 인앱 브라우저 여부 (user agent 기준) */
  inApp: boolean;
  /** 효과음용 AudioContext 상태 (화면에서 넘겨준 값) */
  audioContextState: string;
  displayModeStandalone: boolean;
  iosStandaloneFlag: boolean | null;
  sttCtor: RecognitionCtorName;
  sttSupported: boolean;
  ttsSupported: boolean;
  enVoiceCount: number;
  voiceCount: number;
  micPermission: string;
  basePath: string;
}

export async function collectDiagnostics(provider: SpeechProvider, audioContextState: string): Promise<Diagnostics> {
  const nav = navigator as Navigator & { standalone?: boolean };
  const displayModeStandalone = window.matchMedia("(display-mode: standalone)").matches;
  const iosStandaloneFlag = typeof nav.standalone === "boolean" ? nav.standalone : null;

  let micPermission = "조회 불가";
  try {
    if (navigator.permissions?.query) {
      const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
      micPermission = status.state;
    }
  } catch {
    micPermission = "조회 불가";
  }

  const voices = provider.tts.listVoices();
  return {
    collectedAt: new Date().toISOString(),
    userAgent: navigator.userAgent,
    language: navigator.language,
    secureContext: window.isSecureContext,
    inApp: isKakaoInApp(navigator.userAgent),
    audioContextState,
    runMode: displayModeStandalone || iosStandaloneFlag === true ? "홈 화면 설치 모드" : "브라우저 탭",
    displayModeStandalone,
    iosStandaloneFlag,
    sttCtor: getRecognitionCtorName(),
    sttSupported: provider.stt.isSupported(),
    ttsSupported: provider.tts.isSupported(),
    enVoiceCount: voices.filter((v) => v.lang.toLowerCase().startsWith("en")).length,
    voiceCount: voices.length,
    micPermission,
    basePath: BASE_PATH || "(없음)",
  };
}
