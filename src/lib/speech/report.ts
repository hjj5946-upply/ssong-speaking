import type { Diagnostics } from "./diagnostics";
import type { SttEvent } from "./types";

export interface AttemptRecord {
  id: number;
  sentence: string;
  transcript: string | null;
  confidence: number | null;
  scorePercent: number | null;
  errorCode: string | null;
  events: SttEvent[];
}

export interface TtsRecord {
  sentence: string;
  outcome: string;
  ms: number;
}

const yesNo = (value: boolean) => (value ? "예" : "아니오");

// 실기기 결과를 docs/m0-test-report.md 에 붙여 넣기 쉬운 텍스트로 만든다
export function formatReport(
  diagnostics: Diagnostics | null,
  attempts: AttemptRecord[],
  ttsRecords: TtsRecord[],
): string {
  const lines: string[] = ["[쏭스피킹 M0 음성 진단]"];

  if (diagnostics) {
    lines.push(
      `수집 시각: ${diagnostics.collectedAt}`,
      `실행 모드: ${diagnostics.runMode} (display-mode standalone: ${yesNo(diagnostics.displayModeStandalone)}, navigator.standalone: ${
        diagnostics.iosStandaloneFlag === null ? "해당 없음" : yesNo(diagnostics.iosStandaloneFlag)
      })`,
      `카카오톡 인앱: ${yesNo(diagnostics.inApp)} / AudioContext 상태: ${diagnostics.audioContextState}`,
      `User-Agent: ${diagnostics.userAgent}`,
      `언어: ${diagnostics.language} / 보안 컨텍스트(HTTPS): ${yesNo(diagnostics.secureContext)} / basePath: ${diagnostics.basePath}`,
      `음성 인식(STT): ${diagnostics.sttSupported ? `지원 (${diagnostics.sttCtor})` : "미지원"}`,
      `음성 재생(TTS): ${diagnostics.ttsSupported ? "지원" : "미지원"} / 영어 음성 ${diagnostics.enVoiceCount}개 (전체 ${diagnostics.voiceCount}개)`,
      `마이크 권한: ${diagnostics.micPermission}`,
    );
  } else {
    lines.push("진단 정보를 아직 수집하지 못했어요.");
  }

  lines.push("", "[듣기(TTS) 기록]");
  if (ttsRecords.length === 0) lines.push("(없음)");
  ttsRecords.forEach((record, index) => {
    lines.push(`#${index + 1} "${record.sentence}" → ${record.outcome} (${record.ms}ms)`);
  });

  lines.push("", "[말하기(STT) 시도 기록]");
  if (attempts.length === 0) lines.push("(없음)");
  attempts.forEach((attempt) => {
    const timeline = attempt.events
      .map((e) => `${e.name}${e.detail ? `(${e.detail})` : ""}@${e.at}ms`)
      .join(" ");
    lines.push(
      `#${attempt.id} 문장: "${attempt.sentence}"`,
      `   인식: ${attempt.transcript === null ? "-" : `"${attempt.transcript}"`} / 일치율: ${
        attempt.scorePercent === null ? "-" : `${attempt.scorePercent}%`
      } / 신뢰도: ${attempt.confidence === null ? "-" : attempt.confidence.toFixed(2)} / 에러: ${attempt.errorCode ?? "-"}`,
      `   이벤트: ${timeline || "(없음)"}`,
    );
  });

  return lines.join("\n");
}
