import type { Metadata } from "next";
import { Landing } from "@/features/auth/Landing";
import { OG_BASE, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE } from "@/lib/site";

// 메인은 검색·공유의 대표 주소. 제목·설명은 레이아웃 기본값과 같고, 주소만 자기 자신으로 둔다.
export const metadata: Metadata = {
  title: { absolute: `${SITE_NAME} — ${SITE_TAGLINE}` },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "./" },
  openGraph: { ...OG_BASE, url: "./" },
};

// 메인(랜딩). 로그인 상태에 따라 온보딩/홈으로 보내는 분기는 클라이언트에서 한다.
export default function LandingPage() {
  return <Landing />;
}
