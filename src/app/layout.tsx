import type { Metadata, Viewport } from "next";
import "@/styles/tokens.css";
import "@/styles/globals.css";
import { themeInitScript, THEME_COLORS } from "@/lib/theme";
import { RegisterServiceWorker } from "@/components/RegisterServiceWorker";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { maplestory } from "./fonts";
import {
  OG_BASE,
  OG_IMAGE,
  SITE_DESCRIPTION,
  SITE_KEYWORDS,
  SITE_NAME,
  SITE_TAGLINE,
  SITE_URL,
} from "@/lib/site";

// 공유 카드(카카오톡·페이스북 등 OG, 트위터)와 검색 엔진용 기본 메타.
// 이미지·링크의 절대 주소는 metadataBase(배포 주소)를 기준으로 만들어지므로,
// 하위 경로 배포(/저장소명/)에서도 맞도록 상대 경로("og.png")로 적는다.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${SITE_NAME} — ${SITE_TAGLINE}`, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  applicationName: SITE_NAME,
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "default" },
  formatDetection: { telephone: false },
  robots: { index: true, follow: true },
  openGraph: {
    // 카카오톡 등 공유 카드. 이미지는 public/og.png (1200×630) — `npm run og:image` 로 다시 만들 수 있다.
    ...OG_BASE,
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    images: [OG_IMAGE.url],
  },
  // 오래된 iOS 도 홈 화면 설치 시 앱처럼 열리도록 (Next 가 기본으로 내는 mobile-web-app-capable 과 함께)
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ko"
      className={maplestory.variable}
      data-theme="light"
      data-theme-setting="light"
      suppressHydrationWarning
    >
      <head>
        <meta name="theme-color" content={THEME_COLORS.light} />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <AuthProvider>{children}</AuthProvider>
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
