import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-static";

// 검색 엔진에 알릴 공개 페이지만 넣는다.
// 로그인 사용자 영역(/home/, /me/, /learn/ …), 인증 콜백, 개발용 진단 페이지는 제외한다.
const PUBLIC_PATHS: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "", priority: 1, changeFrequency: "weekly" },
  { path: "welcome/", priority: 0.8, changeFrequency: "monthly" },
  { path: "start/", priority: 0.7, changeFrequency: "monthly" },
  { path: "legal/terms/", priority: 0.3, changeFrequency: "yearly" },
  { path: "legal/privacy/", priority: 0.3, changeFrequency: "yearly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return PUBLIC_PATHS.map(({ path, priority, changeFrequency }) => ({
    url: absoluteUrl(path),
    lastModified,
    changeFrequency,
    priority,
  }));
}
