# CLAUDE.md — 쏭스피킹 개발 규칙 (Claude Code용)

이 파일은 Claude Code가 이 저장소에서 작업할 때 항상 따르는 규칙입니다. 전체 배경은 `GUIDELINES.md`와 `docs/`를 참고하세요.

## 1. 프로젝트 한 줄 요약
영어(추후 일본어) 학습 웹서비스 "쏭스피킹". 듀오링고식 게임화·친구 경쟁 + 말해보카식 개인별 반복 복습(SRS). 지금은 총괄 본인·여자친구·친구들이 쓰는 개인용이며, 정식 론칭 가능성을 열어 두고 뼈대를 잡는다.

## 2. 역할과 작업 방식
- 총괄: 사용자(8~9년차 개발자). 최종 결정권자.
- 기획자: 별도의 Claude 대화. 기능 명세와 프롬프트를 작성하고, 당신의 보고를 검토한다.
- 개발: 당신(Claude Code). 프롬프트에 적힌 범위를 구현한다.
- 매 작업은 `docs/05-prompt-templates.md`의 틀(목표 / 범위 / 하지 말 것 / 완료 기준 / 보고 형식)로 전달된다.

### 현재 상태
(2026-12-08 기준) M0~M4, M5-A(친구 관리), M5-B(프로필), M6-A(문장 만들기), M7-A(전체 랭킹), M8-A(콘텐츠 2차 확대·미사용 함수 정리), M9-A(문장 퀴즈 2종·문장 복습 SRS·복습 탭 단어/문장 전환), M9-B-1(문장 콘텐츠 3차 확대·레벨당 100개), M9-B-2(홈 "오늘의 학습" 체크리스트), M10-A(철자 쓰기 연습)까지 구현하고 DB 에 적용을 마쳤다. M10-B(업적 배지)는 구현 완료, 마이그레이션 `20261226000000_ssong_badges.sql` 이 **적용 대기**다. 적용된 마이그레이션은 26건(`20261201000000`~`20261225000000`), 콘텐츠는 단어 918개·문장 600개(레벨당 100개)다. `ssong_` 함수는 78개, `ssong_` 테이블은 23개다. 배포 주소는 https://hjj5946-upply.github.io/ssong-speaking/ 이다. 열린 일: 갤럭시·아이폰 실기기 확인(특히 STT·PWA 로그인)과 전체 통합 테스트가 아직 미완이다.

작업을 시작하면 먼저 `git pull` 로 최신 main 을 맞추고, `npm install` 후 `npm run lint && npm run typecheck && npm test && npm run build`로 현재 상태를 확인하고, **기존 구조와 합의된 결정(`docs/01-decisions.md`)을 존중**한다. 구조를 바꿔야 한다고 판단되면 구현하지 말고 보고서의 "결정이 필요한 점"에 이유와 함께 적는다.

## 3. 반드시 지킬 원칙
1. **범위 엄수**: 프롬프트에 없는 기능, 라이브러리, 대규모 리팩터링을 임의로 추가하지 않는다. 필요하다고 판단되면 구현하지 말고 보고서의 "결정이 필요한 점"에 이유와 함께 적는다.
2. **애매하면 멈추고 기록**: 요구가 모호하면 가장 작은 안전한 해석으로 구현하고, 그 해석을 보고서에 명시한다. 되돌리기 어려운 결정(데이터 구조 변경, 의존성 교체 등)은 구현 전에 질문한다.
3. **서버 계산 원칙**: XP, 복습 일정, 랭킹 집계 같은 중요한 계산은 서버/DB 쪽(SQL 함수, Edge Function)에서 한다. 클라이언트는 표시와 입력만 맡는다. (M0에는 해당 기능 없음)
4. **RLS 필수**: Supabase를 쓰는 단계부터 모든 테이블에 Row Level Security를 켜고 정책을 작성한다. 저장소가 퍼블릭이므로 보안은 RLS가 책임진다.
5. **비밀 키 금지**: service role key, API 시크릿, 개인 토큰을 코드·문서·커밋 히스토리에 절대 넣지 않는다. 클라이언트에는 공개용(anon) 키만 쓴다. `.env*`는 `.gitignore`에 있고 `.env.example`만 커밋한다.
6. **오리지널 콘텐츠**: 듀오링고·말해보카의 이름, 로고, 캐릭터, 화면, 단어장·문장을 복제하지 않는다. 연두색 계열 브랜드색을 쓰지 않는다. "토익"은 상표이므로 코드·UI에서 "토익형"으로 표기한다.
7. **색 하드코딩 금지**: 모든 색은 `docs/04-design-system.md`의 디자인 토큰(CSS 변수)을 통해서만 쓴다.

## 4. 기술 스택과 제약
- TypeScript(strict) + Next.js(App Router) + React. 패키지 매니저는 npm.
- 호스팅은 GitHub Pages(정적 파일만). 따라서 `next.config`에서 `output: 'export'`를 쓰고 다음을 **사용하지 않는다**: API Routes/Route Handlers, 서버 렌더링(SSR), middleware, `next/image`의 서버 최적화(`images.unoptimized: true`), 서버 액션.
- 저장소 하위 경로 배포를 위해 `basePath`/`assetPrefix`를 환경변수 `NEXT_PUBLIC_BASE_PATH`로 제어한다. 로컬은 빈 값, Pages 배포는 `/저장소명`.
- 백엔드는 Supabase(Postgres, Auth, 필요 시 Edge Functions). M0에서는 연동하지 않는다.
- PWA는 라이브러리 없이 수동 구현(manifest + 최소 service worker)을 우선한다. 오프라인 캐싱은 M1 이후.
- 음성(TTS/STT)은 `SpeechProvider` 인터페이스 뒤에 두고 브라우저 구현을 끼운다. 나중에 유료 API로 교체 가능해야 한다.
- 복습(SRS) 알고리즘도 교체 가능한 모듈로 분리한다. (M2)

## 5. 코드·문서 규칙
- 문서와 주석: 한국어. 코드 식별자(변수, 함수, 파일명): 영어. 커밋 메시지: 한국어.
- 테스트: 핵심 로직(SRS 계산, XP 계산, 문장 유사도 등)만 자동 테스트한다. UI 스냅샷 테스트는 만들지 않는다.
- `npm run lint`, `npm run typecheck`(없으면 `tsc --noEmit`), `npm test`, `npm run build`가 모두 통과해야 작업 완료로 본다.
- 제안 폴더 구조:
  ```
  src/app/            라우트(페이지)
  src/components/     공용 UI 컴포넌트
  src/features/       기능 단위 모듈(learning, review, ranking …)
  src/lib/            순수 로직·유틸(speech, srs, similarity …)
  src/styles/         디자인 토큰, 전역 스타일
  public/             정적 파일(manifest, 아이콘, sw.js)
  docs/               기획·결정 문서
  ```
- 의존성 추가는 최소화하고, 추가했다면 보고서에 이유를 적는다.

## 6. 문서 갱신 규칙
- 작업이 끝나면 `docs/03-roadmap.md`의 체크박스와 `docs/02-architecture.md`의 실제 구조를 사실에 맞게 갱신한다.
- `docs/01-decisions.md`(결정 로그)는 기획자와 총괄이 확정한 내용만 담는다. 직접 수정하지 말고, 제안은 보고서의 "결정이 필요한 점"에 적는다.
- `README.md`의 설치·실행·빌드·배포 방법은 항상 실제로 동작하는 상태로 유지한다.

## 7. 보고 형식 (매 작업 종료 시 반드시)
```
## 만든 것
## 바꾼 파일
## 실행·검증 결과   (실행한 명령과 결과, 실기기 확인이 필요한 항목은 "사용자 확인 필요"로 구분)
## 막힌 점
## 결정이 필요한 점
```
실행하지 않은 것을 실행했다고 쓰지 않는다. 검증하지 못한 항목은 솔직하게 "미검증"으로 적는다.

## 8. 공유 DB 규칙
Supabase 프로젝트는 총괄의 다른 토이 프로젝트와 공유한다. 따라서 아래 규칙을 반드시 지킨다.

- **적용 수단은 하나뿐**: 마이그레이션은 로컬에서만, `.env.local`의 `DATABASE_URL`(총괄이 직접 입력)로 `npx supabase db push --db-url "$DATABASE_URL"` 방식으로 적용한다. 이 외의 원격 접속 수단(`supabase login`/`link`, 대시보드 토큰, service_role 키)은 쓰지 않는다.
- **안전 규칙**
  1. 마이그레이션 SQL은 `ssong_` 접두어 객체의 CREATE/정책/함수만 포함한다. 그 외 객체에 대한 DROP/ALTER/TRUNCATE/DELETE를 쓰지 않는다.
     - `ssong_` 테이블에 대한 데이터 INSERT/upsert는 허용한다 (DELETE/UPDATE는 별도 승인).
  2. 적용 전에 (a) 실행할 SQL 전문, (b) 만들어지는 객체 목록을 먼저 출력하고 멈춘다. 총괄의 승인 문장("적용해")을 받은 뒤에만 `db push`를 실행한다.
     - `db push`는 총괄 승인 후에만 `--yes`를 붙여 실행한다.
  3. `db reset`, `db pull`, `migration repair`, `db push --include-all`은 금지. 원격 이력 충돌 등 예상 밖 오류가 나면 고치지 말고 오류 전문과 함께 보고한다.
  4. 적용 후 `ssong_` 테이블의 RLS 활성 여부와 기존 토이 테이블이 변하지 않았음을 조회로 확인해 보고한다(읽기 쿼리만).
- **`DATABASE_URL` 취급**: `.env.local`에만 둔다. `.gitignore`에 `.env*.local`이 포함되어 있어야 하며, GitHub Actions/배포 설정/문서/로그/커밋 어디에도 넣지 않는다. 변수명에 `NEXT_PUBLIC_`을 붙이지 않는다.

## 9. 실무 절차 (작업하며 굳어진 순서, 2026-12-03 정리)
위 규칙을 바꾸지 않고, 규칙을 지키기 위해 실제로 써 온 절차만 적는다.

- **시작 전 최신화**: 작업을 시작하기 전에 `git pull` 로 main 을 최신으로 맞춘다. 작업 중 다른 커밋이 먼저 들어오면 최신 main 위로 옮기고(stash → pull → pop) 충돌을 해결한다.
- **마이그레이션 번호**: 새 마이그레이션 번호는 이미 적용된 가장 마지막 번호보다 뒤여야 한다(`supabase/migrations/` 와 `docs/02-architecture.md` 의 마이그레이션 표로 확인). 앞 번호로 끼워 넣으면 `db push` 가 순서 문제로 멈추거나 `--include-all` 을 요구하는데, 그 옵션은 금지다(8절).
- **`CREATE OR REPLACE` 기준**: 기존 함수를 교체할 때는 가장 최근 마이그레이션의 정의를 바탕으로 고친다(그 사이 다른 마이그레이션이 같은 함수를 바꿨는지 확인).
- **해시 비교**: Windows(`core.autocrlf=true`)에서는 작업 사본이 CRLF 라서, 마이그레이션 파일의 SHA-256 은 **LF 로 맞춘 내용** 기준으로 계산·비교한다. 보고서에는 줄 수와 이 해시를 적는다.
- **적용과 배포의 순서(R-22)**: 새 화면이 새 열·새 함수를 쓰면 **마이그레이션 먼저 → 화면 배포 나중**. 그 밖의 경우(기존 RPC 응답 모양이 바뀌는 경우 등)는 작업 보고서에 R-22 권고 순서와 이유를 적고 그대로 따른다.
- **적용 후 읽기 확인**: 실제 DB 조회는 `begin transaction read only` 안에서만 하고 끝나면 `rollback` 한다. 같은 트랜잭션에서 쓰기 시도(예: 임시 테이블 만들기)가 `25006`(read_only_sql_transaction)으로 거부되는 것을 함께 확인해 보고한다. 적용 전후 스냅샷(이력 건수, `ssong_` 함수 수와 실행 권한, 주요 행 수, 토이 객체 4범주 md5, 콘텐츠 내용 md5)을 비교한다. md5 계산식과 현재 기준값은 `docs/02-architecture.md` 의 "적용 전후 검증 기준값"을 따른다(옛 값 `15e21ade…`·`49498a4d…`·토이 테이블 10 은 폐기). `DATABASE_URL` 은 출력하지 않는다.
- **스냅샷 스크립트**: 위 기준값을 손으로 다시 쓰지 않도록 `npm run db:snapshot`(`scripts/db-snapshot.mjs`, 읽기 전용)을 쓴다. 적용 **전**과 **후**에 각각 한 번 돌려 출력을 비교한다(`npm run db:snapshot -- --json` 으로 JSON 을 받아 diff 해도 된다). 주의: ① `DATABASE_URL` 은 환경변수에서만 읽고 화면·JSON·오류 메시지에 **출력하지 않는다** ② 모든 조회가 `begin transaction read only` 안에서 돌고 쓰기 문장이 없다 ③ 앱 번들·정적 export·CI(`deploy.yml`)와 무관하다(`pg` 는 devDependency 이고 `src/` 는 쓰지 않는다). 기준값은 스크립트 안 `BASELINE` 에 있으며 표에 "=" / "다름" 으로 표시된다. 기준값이 바뀌면 `docs/02-architecture.md` 와 `BASELINE` 을 함께 고친다.
  ```
  # PowerShell 예 (값은 셸 기록에 남으므로 작업 뒤 창을 닫는다)
  $env:DATABASE_URL = "<.env.local 의 값>"; npm run db:snapshot
  ```
- **배포 확인**: 푸시 후 GitHub Actions(build·deploy) 결과는 GitHub API 로 조회하되, 조회 간격은 30초 이상으로 한다. 성공하면 배포 주소에서 바뀐 화면이 응답하는지 확인한다.
