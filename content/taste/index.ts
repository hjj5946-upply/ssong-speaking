// 맛보기 콘텐츠 목록. 정적 export 라 빌드 때 번들에 포함된다(서버 요청 없음).
// 새 파일(content/taste/{lang}/{purpose}/{level}.json)을 넣으면 여기에도 한 줄 추가한다.
// 등록 누락·형식 오류는 src/lib/taste/content.files.test.ts 가 잡는다.
import enDaily0 from "./en/daily/0.json";
import enDaily1 from "./en/daily/1.json";
import enDaily2 from "./en/daily/2.json";
import enDaily3 from "./en/daily/3.json";
import enDaily4 from "./en/daily/4.json";
import enDaily5 from "./en/daily/5.json";

export const TASTE_SETS: Readonly<Record<string, unknown>> = {
  "en/daily/0": enDaily0,
  "en/daily/1": enDaily1,
  "en/daily/2": enDaily2,
  "en/daily/3": enDaily3,
  "en/daily/4": enDaily4,
  "en/daily/5": enDaily5,
};
