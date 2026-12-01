// 공유 카드 이미지(public/og.png) 생성 (로컬 전용).
// 사용법: npm run og:image
// 문구(src/lib/site.ts)를 고쳤을 때 다시 실행해 이미지를 맞춘다.
// 총괄이 직접 만든 이미지를 쓰려면 이 스크립트를 돌리지 말고 public/og.png 를 덮어쓰면 된다.
// 글꼴: 이미지 생성기(satori)가 메이플스토리 OTF(CFF 윤곽선)를 읽지 못해 기본 고딕으로 그려진다.
import { readFileSync, writeFileSync } from "node:fs";
import { createElement as h } from "react";
import { ImageResponse } from "next/og.js";
import { SITE_NAME, SITE_SHORT_DESCRIPTION, SITE_TAGLINE } from "../src/lib/site.ts";

const OUT = "public/og.png";
const SYMBOL = "public/images/symbol_logo.png";
const SIZE = { width: 1200, height: 630 };

// 디자인 토큰과 같은 값 (docs/04-design-system.md). 이미지 생성에는 CSS 변수를 쓸 수 없어 여기만 직접 적는다.
const BRAND = "#ffc83d";
const ON_BRAND = "#2b2118";
const SURFACE = "#ffffff";

const card = h(
  "div",
  {
    style: {
      width: "100%",
      height: "100%",
      display: "flex",
      flexDirection: "column",
      justifyContent: "center",
      gap: 24,
      padding: "0 96px",
      background: BRAND,
      color: ON_BRAND,
    },
  },
  h(
    "div",
    { style: { display: "flex", alignItems: "center", gap: 28 } },
    // 심볼이 노란 바탕에 묻히지 않게 흰 원 위에 올린다
    h(
      "div",
      {
        style: {
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 128,
          height: 128,
          borderRadius: 999,
          background: SURFACE,
        },
      },
      h("img", {
        src: `data:image/png;base64,${readFileSync(SYMBOL).toString("base64")}`,
        width: 96,
        height: 96,
      }),
    ),
    h("div", { style: { fontSize: 52, fontWeight: 700 } }, SITE_NAME),
  ),
  h("div", { style: { fontSize: 92, fontWeight: 700, lineHeight: 1.2 } }, SITE_TAGLINE),
  h(
    "div",
    { style: { fontSize: 40, fontWeight: 300, lineHeight: 1.4, maxWidth: 940 } },
    SITE_SHORT_DESCRIPTION,
  ),
);

const image = new ImageResponse(card, SIZE);
writeFileSync(OUT, Buffer.from(await image.arrayBuffer()));
console.log(`${OUT} 생성 완료 (${SIZE.width}×${SIZE.height})`);
