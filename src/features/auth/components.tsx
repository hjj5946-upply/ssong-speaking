"use client";

import { useState } from "react";
import { InAppLoginNote } from "@/features/inapp/InAppNotice";
import { useAuth } from "./AuthProvider";

// 카카오 로그인 버튼. 카카오 디자인 가이드(노란 배경, 검정 말풍선 심볼, 검정 85% 라벨)를 따른다.
// 색은 --kakao-* 전용 토큰만 쓴다. 심볼은 직접 그린 말풍선 도형이며,
// 정식 론칭 전에는 카카오가 배포하는 공식 리소스로 교체한다(docs/06-open-issues.md).
export function KakaoSymbol() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M12 3.5c-5.25 0-9.5 3.3-9.5 7.38 0 2.62 1.75 4.92 4.4 6.23l-.9 3.3c-.08.3.26.54.52.37l3.93-2.6c.5.06 1.02.09 1.55.09 5.25 0 9.5-3.3 9.5-7.38S17.25 3.5 12 3.5z"
      />
    </svg>
  );
}

// label: 버튼 문구 (기본 "카카오로 시작하기"). 동작은 같다.
export function KakaoLoginButton({
  disabled = false,
  label = "카카오로 시작하기",
}: {
  disabled?: boolean;
  label?: string;
}) {
  const { signInWithKakao } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onClick = async () => {
    setPending(true);
    setError(null);
    const result = await signInWithKakao();
    // 성공하면 카카오 화면으로 이동하므로 여기서는 실패만 처리한다
    if (result.error) {
      setPending(false);
      setError("카카오 로그인을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  };

  return (
    <div className="stack">
      <button
        type="button"
        className="btn btn-block btn-kakao"
        onClick={onClick}
        disabled={disabled || pending}
      >
        <span className="btn-kakao-symbol">
          <KakaoSymbol />
        </span>
        <span className="btn-kakao-label">{pending ? "카카오로 이동 중…" : label}</span>
      </button>
      <InAppLoginNote />
      {error ? (
        <p role="alert" className="notice notice-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// 세션 확인 중 화면. 정적 HTML 의 첫 화면이기도 해서, 로그인한 사람에게 랜딩이 번쩍 보이지 않는다.
export function LoadingScreen({ label = "불러오는 중…" }: { label?: string }) {
  return (
    <main className="container center-screen" aria-busy="true">
      <div className="spinner" aria-hidden="true" />
      <p className="muted">{label}</p>
    </main>
  );
}

// 프로필 조회 실패 (DB 미적용, 네트워크 오류 등)
export function ProfileErrorScreen() {
  const { reloadProfile, signOut } = useAuth();
  return (
    <main className="container center-screen">
      <p role="alert" className="notice notice-error">
        내 정보를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.
      </p>
      <button type="button" className="btn btn-brand btn-block" onClick={() => void reloadProfile()}>
        다시 시도
      </button>
      <button type="button" className="btn btn-block" onClick={() => void signOut()}>
        로그아웃
      </button>
    </main>
  );
}
