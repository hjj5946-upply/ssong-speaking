"use client";

import { useSyncExternalStore } from "react";
import { BASE_PATH } from "@/lib/basePath";
import { isKakaoInApp, kakaoOpenExternalUrl } from "@/lib/inapp";

// 카카오톡 인앱 브라우저 안내. 인앱이 아니면 아무것도 그리지 않는다(일반 브라우저·PWA 화면은 그대로).
// 판정은 클라이언트에서만 한다: 서버(정적 HTML) 값은 항상 false.

const noopSubscribe = () => () => {};

export function useIsKakaoInApp(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => isKakaoInApp(navigator.userAgent),
    () => false,
  );
}

// 지금 보고 있는 페이지를 외부 브라우저로 여는 주소. 우리 사이트 주소가 아니면 null.
function currentExternalHref(): string | null {
  return kakaoOpenExternalUrl(window.location.href, window.location.origin, BASE_PATH);
}

function useExternalHref(enabled: boolean): string | null {
  return useSyncExternalStore(
    noopSubscribe,
    () => (enabled ? currentExternalHref() : null),
    () => null,
  );
}

// [닫기] 상태: 이 탭(세션) 동안만 기억한다
const BANNER_CLOSED_KEY = "ssong:inapp-banner-closed";
const closedListeners = new Set<() => void>();
let closedInMemory = false;

function readClosed(): boolean {
  if (closedInMemory) return true;
  try {
    return window.sessionStorage.getItem(BANNER_CLOSED_KEY) === "1";
  } catch {
    return false;
  }
}

function closeBanner(): void {
  closedInMemory = true;
  try {
    window.sessionStorage.setItem(BANNER_CLOSED_KEY, "1");
  } catch {
    // 저장이 막혀도 이번 화면 이동 동안은 메모리 값으로 닫힌 상태를 유지한다
  }
  closedListeners.forEach((l) => l());
}

function subscribeClosed(listener: () => void): () => void {
  closedListeners.add(listener);
  return () => closedListeners.delete(listener);
}

const MENU_HINT = "버튼이 안 되면 화면 아래(또는 위) 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요.";

// 랜딩·홈 위쪽 안내 띠. 화면에 고정하지 않고 흐름 안에 둬서 아래쪽 버튼(한 손 조작)을 가리지 않는다.
export function InAppBanner() {
  const inApp = useIsKakaoInApp();
  const closed = useSyncExternalStore(subscribeClosed, readClosed, () => false);
  const href = useExternalHref(inApp);
  if (!inApp || closed) return null;
  return (
    <aside className="inapp-banner" aria-label="카카오톡 브라우저 안내">
      <p className="inapp-banner-text">
        카카오톡 안에서는 소리와 로그인이 불안정할 수 있어요. 크롬이나 사파리에서 열어 주세요.
      </p>
      <p className="small">{MENU_HINT}</p>
      <div className="row inapp-banner-actions">
        {href ? (
          <a href={href} className="btn btn-brand">
            브라우저로 열기
          </a>
        ) : null}
        <button type="button" className="btn" onClick={closeBanner}>
          닫기
        </button>
      </div>
    </aside>
  );
}

// 카카오 로그인 버튼 옆 한 줄 안내 (인앱에서만)
export function InAppLoginNote() {
  const inApp = useIsKakaoInApp();
  const href = useExternalHref(inApp);
  if (!inApp) return null;
  return (
    <p className="small inapp-login-note">
      카카오톡 안에서 로그인하면 크롬·사파리로는 로그인이 옮겨지지 않아요. 크롬이나 사파리에서 열어 로그인해 주세요
      {href ? (
        <>
          {" "}
          (<a href={href}>브라우저로 열기</a>)
        </>
      ) : null}
      .
    </p>
  );
}
