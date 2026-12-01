"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { KakaoLoginButton, LoadingScreen, ProfileErrorScreen } from "./components";
import { useAuthGate } from "./useAuthGate";

type CallbackStatus = { kind: "working" } | { kind: "done" } | { kind: "failed"; reason: string };

// 같은 code 를 두 번 교환하지 않도록(개발 모드 StrictMode 의 이중 실행 등) 결과를 모듈에 보관한다
const exchanges = new Map<string, Promise<string | null>>();

function exchangeOnce(code: string): Promise<string | null> {
  let pending = exchanges.get(code);
  if (!pending) {
    const supabase = getSupabase();
    pending = supabase
      ? supabase.auth.exchangeCodeForSession(code).then(({ error }) => (error ? error.message : null))
      : Promise.resolve("misconfigured");
    exchanges.set(code, pending);
  }
  return pending;
}

// OAuth 복귀 주소의 쿼리/해시에서 값을 읽는다
function readParam(name: string): string | null {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  return query.get(name) ?? hash.get(name);
}

const FRIENDLY_REASON: Record<string, string> = {
  access_denied: "카카오 로그인이 취소되었어요.",
  misconfigured: "로그인 설정이 아직 준비되지 않았어요.",
};

export function AuthCallback() {
  const [status, setStatus] = useState<CallbackStatus>({ kind: "working" });
  // 코드 교환이 끝난 뒤에만 인증 상태에 따라 이동한다
  const { profileError } = useAuthGate(null, { paused: status.kind !== "done" });

  useEffect(() => {
    let alive = true;
    const error = readParam("error");
    const code = readParam("code");
    const finish = (next: CallbackStatus) => {
      if (alive) setStatus(next);
    };

    if (error) {
      // 원문(영문) 사유는 개발자 확인용으로만 콘솔에 남긴다
      console.warn("OAuth 오류", error, readParam("error_description"));
      Promise.resolve().then(() =>
        finish({ kind: "failed", reason: FRIENDLY_REASON[error] ?? "로그인 중 문제가 생겼어요." }),
      );
    } else if (code) {
      exchangeOnce(code).then((message) => {
        if (message) {
          console.warn("로그인 코드 교환 실패", message);
          finish({
            kind: "failed",
            reason:
              FRIENDLY_REASON[message] ??
              "로그인을 마무리하지 못했어요. 같은 브라우저에서 처음부터 다시 시도해 주세요.",
          });
        } else {
          finish({ kind: "done" });
        }
      });
    } else {
      // 코드 없이 들어온 경우: 이미 로그인되어 있으면 맞는 화면으로, 아니면 랜딩으로 이동한다
      Promise.resolve().then(() => finish({ kind: "done" }));
    }
    return () => {
      alive = false;
    };
  }, []);

  if (status.kind === "failed") {
    return (
      <main className="container center-screen">
        <h1>로그인하지 못했어요</h1>
        <p role="alert" className="notice notice-error">
          {status.reason}
        </p>
        <KakaoLoginButton />
      </main>
    );
  }
  if (profileError) return <ProfileErrorScreen />;
  return <LoadingScreen label="로그인하는 중…" />;
}
