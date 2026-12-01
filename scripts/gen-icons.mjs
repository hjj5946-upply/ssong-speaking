// 이미지 산출물 생성 (로컬 전용). 원본은 public/images/ 의 총괄 제작 PNG 두 개다.
//   symbol_logo.png → 앱 아이콘 5개 (파비콘·iOS·PWA)
//   ssong_logo.png  → 히어로용 ssong_logo.webp (용량 축소)
// 사용법: npm run icons
// 원본을 바꿨을 때만 다시 실행한다. 결과물은 저장소에 커밋한다.
// 필요: sharp (Next 가 함께 설치한다. 없다고 나오면 `npm i -D sharp`)
import sharp from "sharp";

const SRC = "public/images/symbol_logo.png";
const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };

// 투명 배경 그대로: 파비콘과 PWA 일반(any) 아이콘
await sharp(SRC).resize(192, 192).png().toFile("src/app/icon.png");
await sharp(SRC).resize(192, 192).png().toFile("public/icons/icon-192.png");
await sharp(SRC).resize(512, 512).png().toFile("public/icons/icon-512.png");

// iOS 홈 화면 아이콘: 투명을 지원하지 않아(검게 나옴) 흰 배경으로 채운다
await sharp(SRC).resize(180, 180).flatten({ background: WHITE }).png().toFile("src/app/apple-icon.png");

// maskable: 기기가 바깥을 잘라내므로 안전 영역(안쪽 80%) 안에 들어오게 72% 크기로 가운데 배치
const inner = await sharp(SRC).resize(368, 368).toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: WHITE } })
  .composite([{ input: inner, gravity: "center" }])
  .png()
  .toFile("public/icons/icon-maskable-512.png");

// 히어로 로고: 원본 PNG 가 174KB 라 WebP 로 줄인다 (품질 90, 약 19KB. 투명 배경 유지)
await sharp("public/images/ssong_logo.png").webp({ quality: 90 }).toFile("public/images/ssong_logo.webp");

console.log("아이콘 5개 + 히어로 로고 WebP 생성 완료");
