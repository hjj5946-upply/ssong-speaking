import localFont from "next/font/local";

// 프로젝트 기본 폰트: 메이플스토리 OTF (Light 300 / Bold 700 두 굵기만 있음).
// next/font/local 을 쓰면 빌드 때 _next/static/media/ 로 복사되고, 주소에 basePath(assetPrefix)가 자동으로 붙는다.
// 원본 파일(src/fonts/)은 수정하지 않는다. 라이선스 표기: docs/04-design-system.md
export const maplestory = localFont({
  src: [
    { path: "../fonts/Maplestory OTF Light.otf", weight: "300", style: "normal" },
    { path: "../fonts/Maplestory OTF Bold.otf", weight: "700", style: "normal" },
  ],
  variable: "--font-maplestory",
  display: "swap",
});
