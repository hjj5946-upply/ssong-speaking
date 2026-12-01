// 맛보기 콘텐츠 목록. 정적 export 라 빌드 때 번들에 포함된다(서버 요청 없음).
// 새 파일(content/taste/{lang}/{purpose}/{level}.json)을 넣으면 여기에도 한 줄 추가한다.
// 등록 누락·형식 오류는 src/lib/taste/content.files.test.ts 가 잡는다.
import enDaily1 from "./en/daily/1.json";
import enDaily2 from "./en/daily/2.json";

export const TASTE_SETS: Readonly<Record<string, unknown>> = {
  "en/daily/1": enDaily1,
  "en/daily/2": enDaily2,
};
