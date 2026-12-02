// 카카오톡 인앱 브라우저 판정과 "외부 브라우저로 열기" 주소 만들기 (순수 함수).
// 화면에서는 클라이언트에서만 부른다(정적 export 라 서버 렌더 시점에는 user agent 가 없다).
// 근거: user agent 의 KAKAOTALK 표기·kakaotalk://web/openExternal 스킴 모두 카카오 공식 문서가 아니라
// 커뮤니티에서 널리 쓰는 방식이다(docs/06-open-issues.md R-23). 카카오톡이 바꾸면 동작하지 않을 수 있다.

export function isKakaoInApp(userAgent: string): boolean {
  return /KAKAOTALK/i.test(userAgent);
}

/**
 * 우리 사이트(같은 origin, basePath 아래) 주소일 때만 카카오톡 외부 열기 스킴을 돌려준다.
 * 그 외(다른 사이트, javascript: 등, 해석 불가)는 null.
 */
export function kakaoOpenExternalUrl(target: string, siteOrigin: string, basePath: string): string | null {
  let url: URL;
  let origin: URL;
  try {
    url = new URL(target);
    origin = new URL(siteOrigin);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.origin !== origin.origin) return null;
  if (url.username || url.password) return null;
  const base = basePath.replace(/\/+$/, "");
  if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`)) return null;
  return `kakaotalk://web/openExternal?url=${encodeURIComponent(url.href)}`;
}

export const TTS_UNAVAILABLE_DEFAULT = "이 기기에서는 듣기를 쓸 수 없어요.";
export const TTS_UNAVAILABLE_IN_APP = "카카오톡 안에서는 발음 듣기가 안 돼요. 크롬이나 사파리에서 열어 주세요.";

export function ttsUnavailableMessage(inApp: boolean): string {
  return inApp ? TTS_UNAVAILABLE_IN_APP : TTS_UNAVAILABLE_DEFAULT;
}
