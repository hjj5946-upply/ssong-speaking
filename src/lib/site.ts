// 사이트 공통 메타 정보 (제목·설명·주소). 메타태그, 공유 카드(OG), sitemap, robots 가 모두 이 값을 쓴다.

export const SITE_NAME = "쏭스피킹";

/** 검색·공유 카드에 쓰는 한 줄 소개 */
export const SITE_TAGLINE = "무료로 외국어 배우기";

/** 공유 카드와 검색 결과에 보이는 설명 */
export const SITE_DESCRIPTION =
  "친구와 함께 무료로 다국어를 배워보세요. 단어를 외우고, 소리 내어 따라 말하고, 잊을 때쯤 다시 만나는 복습까지 하루 몇 분이면 충분해요.";

/** 공유 카드 이미지처럼 짧게 들어가야 하는 자리에 쓰는 한 줄 */
export const SITE_SHORT_DESCRIPTION = "친구와 함께 무료로 다국어를 배워보세요";

/** 공유 카드 이미지(public/og.png). 페이지마다 openGraph 를 덮어쓰므로 이 값을 함께 넣어 준다.
 *  상대 경로라서 metadataBase(배포 주소) 기준으로 절대 주소가 된다. */
export const OG_IMAGE = {
  url: "og.png",
  width: 1200,
  height: 630,
  alt: `${SITE_NAME} — ${SITE_TAGLINE}`,
};

/** 모든 페이지가 공통으로 쓰는 openGraph 값.
 *  페이지에서 openGraph 를 적으면 레이아웃 값이 통째로 대체되므로, 항상 이 값을 펼쳐 쓰고 url 만 덧붙인다. */
export const OG_BASE = {
  type: "website" as const,
  siteName: SITE_NAME,
  locale: "ko_KR",
  images: [OG_IMAGE],
};

/** 검색 엔진용 주요 낱말 */
export const SITE_KEYWORDS = [
  "무료 영어 공부",
  "무료 외국어 학습",
  "영어 단어 암기",
  "영어 말하기 연습",
  "반복 복습",
  "친구와 함께 공부",
  "쏭스피킹",
];

// 배포 주소. 빌드 때 NEXT_PUBLIC_SITE_URL 로 주입한다(워크플로에서 GitHub Pages 주소를 넣는다).
// 값이 없으면 로컬 개발 주소로 본다. 끝에 항상 "/" 를 붙여 두어야 상대 경로(예: "og.png")가
// 하위 경로 배포(/저장소명/)에서도 올바른 절대 주소로 바뀐다.
const RAW_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";

export const SITE_URL = RAW_SITE_URL.endsWith("/") ? RAW_SITE_URL : `${RAW_SITE_URL}/`;

/** 사이트 안 경로를 절대 주소로 바꾼다. path 는 앞에 "/" 가 없는 형태("legal/terms/")를 쓴다. */
export function absoluteUrl(path = ""): string {
  return new URL(path, SITE_URL).toString();
}
