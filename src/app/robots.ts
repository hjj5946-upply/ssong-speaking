import type { MetadataRoute } from "next";
import { BASE_PATH } from "@/lib/basePath";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-static";

// 개인 기록이 보이는 화면과 개발용 페이지는 색인하지 않는다.
// 주의: GitHub Pages 프로젝트 사이트(/저장소명/)에서는 이 파일이 하위 경로에 놓여
// 크롤러가 읽는 호스트 루트(/robots.txt)가 아니다. 사용자 사이트(<아이디>.github.io)이거나
// 별도 도메인을 붙였을 때 제대로 동작한다. 그 전까지는 sitemap 을 검색 콘솔에 직접 등록한다.
const DISALLOW = ["home/", "me/", "learn/", "review/", "ranking/", "onboarding/", "auth/", "lab/"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: `${BASE_PATH}/`,
      disallow: DISALLOW.map((path) => `${BASE_PATH}/${path}`),
    },
    sitemap: absoluteUrl("sitemap.xml"),
  };
}
