import type { Metadata, Viewport } from "next";
import "@/styles/tokens.css";
import "@/styles/globals.css";
import { themeInitScript, THEME_COLORS } from "@/lib/theme";
import { RegisterServiceWorker } from "@/components/RegisterServiceWorker";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { maplestory } from "./fonts";

export const metadata: Metadata = {
  title: { default: "쏭스피킹", template: "%s · 쏭스피킹" },
  description: "친구와 함께 꾸준히 영어를 늘리는 학습 서비스",
  applicationName: "쏭스피킹",
  appleWebApp: { capable: true, title: "쏭스피킹", statusBarStyle: "default" },
  formatDetection: { telephone: false },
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
