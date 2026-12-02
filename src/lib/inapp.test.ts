import { describe, expect, it } from "vitest";
import { isKakaoInApp, kakaoOpenExternalUrl, ttsUnavailableMessage } from "./inapp";

const ANDROID_KAKAO =
  "Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36;KAKAOTALK 2610310";
const IOS_KAKAO =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.9.0";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const IOS_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

describe("isKakaoInApp", () => {
  it("카카오톡 인앱(안드로이드·iOS)을 알아본다", () => {
    expect(isKakaoInApp(ANDROID_KAKAO)).toBe(true);
    expect(isKakaoInApp(IOS_KAKAO)).toBe(true);
    expect(isKakaoInApp("... kakaotalk 1.0")).toBe(true);
  });

  it("일반 브라우저와 빈 값은 인앱이 아니다", () => {
    expect(isKakaoInApp(ANDROID_CHROME)).toBe(false);
    expect(isKakaoInApp(IOS_SAFARI)).toBe(false);
    expect(isKakaoInApp("")).toBe(false);
    expect(isKakaoInApp("KakaoStory")).toBe(false);
  });
});

describe("kakaoOpenExternalUrl", () => {
  const origin = "https://example.github.io";
  const base = "/ssong-speaking";

  it("우리 사이트 주소는 인코딩해 스킴에 넣는다", () => {
    expect(kakaoOpenExternalUrl("https://example.github.io/ssong-speaking/home/?a=1&b=2", origin, base)).toBe(
      "kakaotalk://web/openExternal?url=" +
        encodeURIComponent("https://example.github.io/ssong-speaking/home/?a=1&b=2"),
    );
    expect(kakaoOpenExternalUrl("https://example.github.io/ssong-speaking", origin, base)).not.toBeNull();
  });

  it("basePath 가 비어 있으면(로컬) 같은 origin 이면 모두 허용", () => {
    expect(kakaoOpenExternalUrl("http://localhost:3000/", "http://localhost:3000", "")).toBe(
      "kakaotalk://web/openExternal?url=" + encodeURIComponent("http://localhost:3000/"),
    );
  });

  it("다른 사이트·다른 포트·다른 프로토콜은 거부", () => {
    expect(kakaoOpenExternalUrl("https://evil.example/ssong-speaking/", origin, base)).toBeNull();
    expect(kakaoOpenExternalUrl("https://example.github.io.evil.example/ssong-speaking/", origin, base)).toBeNull();
    expect(kakaoOpenExternalUrl("http://example.github.io/ssong-speaking/", origin, base)).toBeNull();
    expect(kakaoOpenExternalUrl("https://example.github.io:8443/ssong-speaking/", origin, base)).toBeNull();
  });

  it("basePath 밖의 같은 origin 주소는 거부 (같은 github.io 의 다른 저장소)", () => {
    expect(kakaoOpenExternalUrl("https://example.github.io/other-repo/", origin, base)).toBeNull();
    expect(kakaoOpenExternalUrl("https://example.github.io/ssong-speaking-evil/", origin, base)).toBeNull();
  });

  it("javascript:·data:·계정 정보 포함·해석 불가 주소는 거부", () => {
    expect(kakaoOpenExternalUrl("javascript:alert(1)", origin, base)).toBeNull();
    expect(kakaoOpenExternalUrl("data:text/html,hi", origin, base)).toBeNull();
    expect(kakaoOpenExternalUrl("https://user:pw@example.github.io/ssong-speaking/", origin, base)).toBeNull();
    expect(kakaoOpenExternalUrl("/ssong-speaking/home/", origin, base)).toBeNull();
    expect(kakaoOpenExternalUrl("https://example.github.io/ssong-speaking/", "not a url", base)).toBeNull();
  });
});

describe("ttsUnavailableMessage", () => {
  it("인앱이면 카카오톡 안내, 아니면 기존 문구", () => {
    expect(ttsUnavailableMessage(true)).toContain("카카오톡");
    expect(ttsUnavailableMessage(false)).toBe("이 기기에서는 듣기를 쓸 수 없어요.");
  });
});
