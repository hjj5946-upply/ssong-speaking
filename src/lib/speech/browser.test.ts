import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TTS_START_TIMEOUT_MS, createBrowserSpeechProvider } from "./browser";
import { SpeechError } from "./types";

// 최소한의 가짜 speechSynthesis. mode 로 반응을 고른다.
type Mode = "normal" | "silent" | "slow-end" | "error";

class FakeUtterance {
  lang = "";
  voice: unknown = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  constructor(public text: string) {}
}

function install(mode: Mode) {
  const cancel = vi.fn();
  const synth = {
    getVoices: () => [],
    cancel,
    speak(u: FakeUtterance) {
      if (mode === "silent") return;
      if (mode === "error") {
        setTimeout(() => u.onerror?.({ error: "synthesis-failed" }), 10);
        return;
      }
      setTimeout(() => u.onstart?.(), 10);
      setTimeout(() => u.onend?.(), mode === "slow-end" ? TTS_START_TIMEOUT_MS * 3 : 50);
    },
  };
  vi.stubGlobal("window", { speechSynthesis: synth, SpeechSynthesisUtterance: FakeUtterance });
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  return { cancel };
}

describe("브라우저 TTS 무응답 처리", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("정상 재생은 끝나면 성공", async () => {
    install("normal");
    const done = createBrowserSpeechProvider().tts.speak("hello", "en-US");
    await vi.advanceTimersByTimeAsync(100);
    await expect(done).resolves.toBeUndefined();
  });

  it("시작·끝 이벤트가 제한 시간 안에 없으면 no-response 로 실패하고 재생을 취소한다", async () => {
    const { cancel } = install("silent");
    const done = createBrowserSpeechProvider().tts.speak("hello", "en-US");
    const check = expect(done).rejects.toMatchObject({ code: "no-response" });
    await vi.advanceTimersByTimeAsync(TTS_START_TIMEOUT_MS + 1);
    await check;
    await expect(done).rejects.toBeInstanceOf(SpeechError);
    // speak 직전 1번 + 시간 초과 1번
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it("시작 이벤트가 오면 긴 문장이 제한 시간을 넘겨도 실패로 보지 않는다", async () => {
    install("slow-end");
    const done = createBrowserSpeechProvider().tts.speak("a long sentence", "en-US");
    await vi.advanceTimersByTimeAsync(TTS_START_TIMEOUT_MS * 3 + 10);
    await expect(done).resolves.toBeUndefined();
  });

  it("오류 이벤트는 그대로 실패", async () => {
    install("error");
    const done = createBrowserSpeechProvider().tts.speak("hello", "en-US");
    const check = expect(done).rejects.toMatchObject({ code: "synthesis-failed" });
    await vi.advanceTimersByTimeAsync(20);
    await check;
  });
});
