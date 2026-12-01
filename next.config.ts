import type { NextConfig } from "next";

// GitHub Pages 프로젝트 사이트는 /저장소명 아래에 배포된다.
// 로컬 개발은 빈 값, 배포는 워크플로에서 /저장소명 으로 주입한다.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  ...(basePath ? { basePath, assetPrefix: basePath } : {}),
};

export default nextConfig;
