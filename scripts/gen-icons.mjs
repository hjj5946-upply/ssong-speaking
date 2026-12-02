// 이미지 산출물 생성 (로컬 전용). 원본은 public/images/ 의 총괄 제작 PNG 세 개다.
//   symbol_logo.png     → 앱 아이콘 5개 (파비콘·iOS·PWA)
//   ssong_logo.png      → 화면 로고용 ssong_logo.webp (용량 축소)
//   character_image.png → 랜딩 히어로용 character_image.webp (투명 여백 잘라냄 + 용량 축소)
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

// 히어로 캐릭터: 원본 둘레의 투명 여백을 잘라내고 WebP 로 줄인다 (바깥 배경은 투명 유지).
// 원본은 눈의 반짝임이 흰색이 아니라 투명 구멍이라 다크 배경에서 검게 비친다 → 바깥과 이어지지 않은
// 안쪽의 투명·반투명 픽셀만 흰색 위에 합성해 불투명하게 채운다(바깥 가장자리의 부드러운 경계는 그대로).
const trimmed = await sharp("public/images/character_image.png")
  .trim({ threshold: 1 })
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const hero = await sharp(fillEnclosedHoles(trimmed.data, trimmed.info.width, trimmed.info.height), {
  raw: { width: trimmed.info.width, height: trimmed.info.height, channels: 4 },
})
  .webp({ quality: 90 })
  .toFile("public/images/character_image.webp");
console.log(`히어로 캐릭터: ${hero.width}x${hero.height}, ${hero.size} bytes`);

console.log("아이콘 5개 + 로고 WebP + 히어로 캐릭터 WebP 생성 완료");

/** 가장자리에서 이어지는 "불투명하지 않은" 픽셀은 바깥. 나머지 중 불투명하지 않은 픽셀은 흰색 위에 합성한다 */
function fillEnclosedHoles(data, width, height) {
  const outside = new Uint8Array(width * height);
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = y * width + x;
    if (outside[i] || data[i * 4 + 3] === 255) return;
    outside[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < width; x += 1) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    push(0, y);
    push(width - 1, y);
  }
  while (stack.length > 0) {
    const i = stack.pop();
    const x = i % width;
    const y = (i - x) / width;
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  const out = Buffer.from(data);
  for (let i = 0; i < width * height; i += 1) {
    const a = out[i * 4 + 3];
    if (outside[i] || a === 255) continue;
    for (let c = 0; c < 3; c += 1) out[i * 4 + c] = Math.round((out[i * 4 + c] * a + 255 * (255 - a)) / 255);
    out[i * 4 + 3] = 255;
  }
  return out;
}
