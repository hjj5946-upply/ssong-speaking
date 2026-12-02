"use client";

import { useCallback, useEffect, useState } from "react";
import { useIsKakaoInApp } from "@/features/inapp/InAppNotice";
import { ttsUnavailableMessage } from "@/lib/inapp";
import { createBrowserSpeechProvider, type SpeechProvider } from "@/lib/speech";

let provider: SpeechProvider | null = null;

function getProvider(): SpeechProvider {
  provider ??= createBrowserSpeechProvider();
  return provider;
}

// 듣기 버튼용. 지원하지 않거나 한 번 실패(무응답 포함)하면 버튼만 비활성으로 두고 학습은 계속한다.
// unavailableText: 듣기를 쓸 수 없을 때 보여 줄 문구 (카카오톡 인앱이면 외부 브라우저 안내)
export function useTts(lang: string) {
  const [failed, setFailed] = useState(false);
  const supported = typeof window !== "undefined" && getProvider().tts.isSupported();
  const inApp = useIsKakaoInApp();

  // 화면을 떠나면 재생을 멈춘다
  useEffect(() => () => getProvider().tts.cancel(), []);

  const speak = useCallback(
    (text: string) => {
      getProvider()
        .tts.speak(text, lang)
        .catch((error: unknown) => {
          console.warn("음성 재생 실패", error);
          setFailed(true);
        });
    },
    [lang],
  );

  return { available: supported && !failed, speak, unavailableText: ttsUnavailableMessage(inApp) };
}
