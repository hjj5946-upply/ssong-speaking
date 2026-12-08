# 쏭스피킹

친구·연인과 함께 쓰는 개인용 영어 학습 웹서비스. 듀오링고의 게임화·친구 경쟁과 말해보카의 개인별 어휘·반복 복습(SRS)을 결합해, 재미있게 경쟁하면서 실제 영어 실력을 높이는 것이 목표입니다. 반응이 좋으면 정식 론칭도 염두에 둡니다.

> 현재 상태 (2026-12-08 기준): **M0~M4, M5-A, M5-B, M6-A, M7-A, M8-A, M9-A, M9-B-1, M9-B-2, M10-A(철자 쓰기) 구현·적용 완료, M10-B(업적 배지) 구현 완료**. DB 마이그레이션 27건 중 26건(`20261201000000`~`20261225000000`)이 적용되어 있고 `20261226000000`(배지)은 적용 대기입니다. 콘텐츠는 단어 918개·문장 600개이고 화면은 GitHub Pages 에 배포되어 있습니다. 실기기 확인·DB 연동 수동 점검은 일부 남아 있습니다(`docs/03-roadmap.md`). 기본 폰트는 메이플스토리 OTF입니다.
>
> 배포 주소: https://hjj5946-upply.github.io/ssong-speaking/

## 주요 기능
| 기능 | 내용 | 위치 |
|---|---|---|
| 가입·온보딩 | 카카오 로그인 → 닉네임만 정하면 가입(자유 가입, 초대 코드는 휴면). 게스트는 로그인 없이 언어·목적·수준(짧은 레벨 테스트 가능) → 맛보기 1세트 → 가입 후 설정 이관 | `src/features/{auth,guest}/` |
| 단어 학습 | 서버가 고른 새 단어 10개를 카드로 보고 퀴즈 3종(뜻 고르기·단어 고르기·예문 빈칸)으로 확인. 정답 판정은 서버 | `src/features/learn/` |
| 복습(SRS) | 상자 0~5(바로/1/3/7/14/30일), 맞히면 +1·틀리면 0. 간격 계산은 SQL 함수 하나 | `src/features/learn/`, `ssong_srs_next` |
| 말하기 연습 | 문장 10개를 듣고 따라 말하기(브라우저 음성 인식). 인식을 쓸 수 없으면 자기 평가. 채점·XP 는 서버, 하루 300 XP 상한 | `src/features/speaking/` |
| 문장 만들기 | 한국어 뜻을 보고 섞인 단어 조각을 순서대로 눌러 문장 완성. 판정·XP 는 서버, 하루 300 XP 상한(말하기와 별도), 소리 없이도 끝까지 진행 | `src/features/build/` |
| XP·출석·랭킹 | 세트마다 XP(서버 기록), 연속 출석, 이번 주 친구 랭킹(월요일 0시 KST 초기화) | `src/features/{dashboard,ranking}/` |
| 전체 랭킹 | 랭킹 탭 [친구 / 전체] 전환. 전체는 공개한 사람 중 이번 주 XP 상위 50명 + 내 순위. 집계·순위는 서버, 친구 랭킹과 같은 규칙 | `src/features/ranking/GlobalRankingCard.tsx` |
| 친구 | 8자 친구 코드로 추가(요청·수락 없음), 삭제(양쪽 삭제), 인원 상한 30명 | `src/features/ranking/` |
| 프로필 | 닉네임 변경(7일 1회, 서버 강제), 아바타 프리셋 12종(사진 업로드 없음), 전체 랭킹 공개 스위치 | `src/features/profile/`, `src/components/Avatar.tsx` |
| 인앱 브라우저 대응 | 카카오톡 인앱일 때 안내 띠·외부 브라우저 열기, 듣기(TTS) 불가 시 버튼만 비활성 | `src/features/inapp/`, `src/lib/inapp.ts` |

## 콘텐츠 현황
| 종류 | 개수 | 레벨별 | 트랙 연결 |
|---|---|---|---|
| 단어 (`content/words/en/`) | 918 | Lv0~4 각 150, Lv5 168 | 1510 |
| 문장 (`content/sentences/en/`) | 600 | 레벨당 100 (Lv0~5) | 916 |

개수는 콘텐츠 파일 기준입니다. 트랙 연결 수는 각 항목의 `tracks` 길이를 모두 더한 값입니다(한 항목이 두 트랙에 속하면 2로 센다). 2026-12-04 M8-A 로 단어 +300·문장 +120 을 더하고 DB 에 적용했고(단어 918, 빈칸 가능 단어 879개), 2026-12-05 M9-B-1 로 문장을 +230 해서 **레벨당 100개(총 600개)** 로 맞추고 DB 에 적용했습니다(빈칸 가능 문장 593개). 레벨 테스트 48문항(`content/placement/en.json`), 맛보기는 daily Lv0~5(다른 목적은 daily 폴백). 일본어 콘텐츠는 없습니다.

## 지금 들어 있는 것
| 기능 | 위치 |
|---|---|
| 랜딩(`/`) → 시작 방식 선택(`/welcome/`) → 카카오 로그인 → 닉네임 가입(`/onboarding/`) → 홈(`/home/`) | `src/features/auth/`, `src/app/` |
| 게스트 온보딩 `/start/`(언어·목적·수준·짧은 테스트) → 맛보기 `/start/taste/` → 로그인 유도, 가입 후 설정 이관 | `src/features/guest/`, `src/lib/{guest,placement,taste}/` |
| 정적 콘텐츠(레벨 테스트 문항, 맛보기 세트). 새 파일은 `index.ts`에 등록(누락 시 `npm test` 실패) | `content/` |
| 로그인 영역: 하단 탭 5개(홈·학습·복습·랭킹·내 정보), 홈(연속 출석·XP·학습 현황·12주 잔디), 학습 탭(단어 학습·철자 쓰기·문장 퀴즈·말하기 연습·문장 만들기), 복습 탭·복습 세션, 랭킹 탭(순위·친구 코드·친구 추가·삭제), 내 정보(닉네임·아바타·학습 설정·효과음·테마) | `src/app/(app)/`, `src/features/{app,learn,dashboard}/`, `src/lib/{learn,dashboard}/` |
| 복습(간격 반복, 상자 0~5)·서버 정답 판정·대시보드 집계는 DB 함수(`ssong_srs_next`, `ssong_start_review`, `ssong_submit_answers`, `ssong_get_dashboard`) | `supabase/migrations/20261205000000_ssong_review.sql` |
| 단어 시드 SQL 생성: `content/words/{lang}/{level}.json` → `npm run seed:words -- --out supabase/migrations/<타임스탬프>_ssong_words_seed.sql` (DB 접속 없음, 적용은 승인 후 db push) | `scripts/gen-word-seed.mjs` |
| 문장 시드 SQL 생성: `content/sentences/{lang}/{level}.json` → `npm run seed:sentences -- --out supabase/migrations/<타임스탬프>_ssong_sentences_seed.sql` (같은 방식) | `scripts/gen-sentence-seed.mjs` |
| 콘텐츠 집필 규칙 검사: `npm run validate:content` (글자 종류·길이·트랙·전역 유일성·레벨별 개수. `npm test` 에도 들어 있다) | `scripts/validate-content.mjs`, `src/lib/content/` |
| Supabase 클라이언트(공개 env 2개만), 닉네임 규칙·가입 결과 코드(순수 함수 + 테스트) | `src/lib/supabase/`, `src/lib/auth/` |
| DB 마이그레이션 27건(`ssong_` 객체만, 모든 테이블 RLS). 26건 적용됨, `20261226000000` 적용 대기. 목록·적용일은 `docs/02-architecture.md` | `supabase/migrations/` |
| 공유 DB 읽기 전용 스냅샷: `npm run db:snapshot` (적용 전후 비교용. `DATABASE_URL` 은 환경변수에서만 읽고 출력하지 않음, 모든 조회가 `begin transaction read only` 안. 앱 번들·CI 와 무관) | `scripts/db-snapshot.mjs` |
| Next.js(App Router) + TypeScript strict, 정적 export, 하위 경로(basePath) 지원 | `next.config.ts` |
| 디자인 토큰(라이트/다크 색 변수)과 테마 전환(라이트·다크·시스템, 기본 라이트, 깜빡임 방지) | `src/styles/tokens.css`, `src/lib/theme.ts`, `src/components/ThemeToggle.tsx` |
| 프로필: 닉네임 변경(7일 1회, 서버 강제)과 아바타 12종(직접 그린 SVG, 색 4 × 모양 3). 홈·랭킹·내 정보에 표시 | `src/components/Avatar.tsx`, `src/features/profile/`, `src/lib/profile/` |
| PWA 기본: manifest, 앱 아이콘(심볼 로고에서 생성, `npm run icons`), 최소 service worker(오프라인 캐싱 없음) | `src/app/manifest.ts`, `public/sw.js`, `public/icons/`, `scripts/gen-icons.mjs` |
| 음성 실험 페이지 `/lab/speech`: 듣기(TTS), 말하기 인식(STT), 일치율, 진단 정보, 결과 복사 (실기기 진단용. 화면 링크 없이 주소로만 접근) | `src/features/speech-lab/`, `src/lib/speech/` |
| 이용약관 `/legal/terms`, 개인정보 처리방침 `/legal/privacy` (랜딩 최하단에서 연결) | `src/app/legal/`, `src/features/legal/` |
| SEO·공유 카드: 제목·설명·키워드, 카카오톡 등 OG/트위터 카드, 페이지별 canonical | `src/lib/site.ts`, `src/app/layout.tsx` |
| 공유 카드 이미지 `public/og.png` (1200×630, `npm run og:image` 로 재생성) | `scripts/gen-og-image.mjs` |
| `sitemap.xml`, `robots.txt` (공개 페이지만 색인, 로그인 영역 제외) | `src/app/sitemap.ts`, `src/app/robots.ts` |
| 문장 만들기 `/learn/build/`: 한국어 뜻을 보고 섞인 단어 조각을 순서대로 눌러 문장 완성(서버 판정·XP, 소리 없이 진행) | `src/features/build/`, `src/lib/build/` |
| 문장 일치율 계산(순수 함수)과 단위 테스트 | `src/lib/similarity/` |
| GitHub Pages 자동 배포 워크플로 | `.github/workflows/deploy.yml` |

## 실행·빌드
필요 환경: **Node.js 22.12 이상**, npm

```bash
npm install        # 의존성 설치
npm run dev        # 개발 서버 → http://localhost:3000
npm run lint       # 린트
npm run typecheck  # 타입 검사
npm test           # 단위 테스트 + DB 테스트(PGlite, 메모리 DB)
npm run test:db    # DB 테스트만 (supabase/tests, 마이그레이션 SQL 동작 확인. 실제 DB 접속 없음)
npm run validate:content  # 콘텐츠(단어·문장) 집필 규칙 검사
npm run build      # 정적 export → out/ 폴더 생성
npm run seed:words -- --out <파일>      # 단어 콘텐츠 → 시드 SQL 생성 (DB 접속 없음)
npm run seed:sentences -- --out <파일>  # 문장 콘텐츠 → 시드 SQL 생성 (DB 접속 없음)
npm run og:image   # 공유 카드 이미지 public/og.png 재생성
npm run icons      # 앱 아이콘·로고·히어로 이미지 산출물 재생성
```
현재 `npm test` 는 34개 파일, 451개 테스트입니다(2026-12-03).

### 환경변수 (`.env.local`)
`.env.example`을 복사해 `.env.local`을 만들고 값을 채웁니다. `.env.local`은 커밋되지 않습니다.

| 이름 | 용도 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 화면에서 쓰는 Supabase 공개용 값. 비어 있어도 앱은 뜨고 랜딩에 "로그인 설정이 준비되지 않았어요" 안내가 나옵니다 |
| `DATABASE_URL` | **로컬 전용.** 마이그레이션 적용에만 사용. CI·문서·커밋에 넣지 않습니다 |

### DB 마이그레이션 (총괄만, 로컬에서)
Supabase 프로젝트를 다른 토이 프로젝트와 같이 쓰므로 `CLAUDE.md`의 **8. 공유 DB 규칙**을 반드시 따릅니다. 적용은 승인 후 아래 한 가지 방법으로만 합니다.
```bash
set -a; . ./.env.local; set +a          # DATABASE_URL 을 현재 셸에만 불러오기 (값을 출력하지 않기)
npx supabase db push --db-url "$DATABASE_URL"
```
마이그레이션과 화면 배포의 순서는 변경마다 정합니다(`docs/06-open-issues.md` R-22). 새 화면이 새 열·새 함수를 쓰면 **마이그레이션 먼저, 화면 배포 나중**이고, 기존 RPC 응답 모양이 바뀌면 적용 직후 바로 화면을 배포합니다. 작업 보고서의 R-22 권고를 따릅니다.

초대 코드는 휴면 상태입니다(초대제 복귀 시 `docs/07-invite-codes.md` 참고).

### 카카오 로그인 설정 (총괄)
1. 카카오 디벨로퍼스: 카카오 로그인 활성화, Redirect URI에 `https://<프로젝트>.supabase.co/auth/v1/callback`, 동의항목은 닉네임·프로필 사진만.
2. Supabase → Authentication → Providers → Kakao 활성화(REST API 키, Client Secret), "Allow users without an email" 켜기.
3. Supabase → Authentication → URL Configuration → **Redirect URLs에 추가**(Site URL은 바꾸지 않음): `http://localhost:3000/auth/callback/`, `https://<아이디>.github.io/<저장소명>/auth/callback/`.
4. 수동 검증 체크리스트: `docs/m1a-manual-checklist.md`.

- 개발 서버(`npm run dev`)에서는 service worker가 꺼져 있습니다. PWA 설치 동작은 `npm run build` 결과를 서버로 띄워 확인하세요.
- 마이크는 **HTTPS 또는 localhost**에서만 동작합니다. 폰으로 테스트하려면 GitHub Pages 배포 주소를 쓰는 것이 가장 간단합니다.

### 하위 경로로 미리 확인하기 (GitHub Pages와 같은 조건)
GitHub Pages 프로젝트 사이트는 `https://<아이디>.github.io/<저장소명>/` 주소를 씁니다. 같은 조건으로 로컬에서 확인하려면:

```bash
NEXT_PUBLIC_BASE_PATH=/ssong-speaking npm run build
mkdir -p /tmp/site && ln -sfn "$(pwd)/out" /tmp/site/ssong-speaking
cd /tmp/site && python3 -m http.server 4173
# → http://localhost:4173/ssong-speaking/
```
(Windows에서는 `out` 폴더를 `site/ssong-speaking` 폴더 안에 복사한 뒤 `site` 폴더에서 정적 서버를 띄우면 됩니다.)

## 배포 (GitHub Pages)
1. GitHub에서 **퍼블릭 저장소**를 만들고 이 폴더의 내용을 올립니다. (GitHub Pages는 퍼블릭 저장소에서 무료입니다.)
2. 저장소 **Settings → Pages → Source**를 **GitHub Actions**로 설정합니다.
   - **Settings → Secrets and variables → Actions → Variables**에 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`를 등록합니다(공개용 값이라 Variables 사용). `DATABASE_URL`은 등록하지 않습니다.
3. `main` 브랜치에 푸시하면 `.github/workflows/deploy.yml`이 lint·타입 검사·테스트·빌드를 거쳐 배포합니다. 빌드 때 `NEXT_PUBLIC_BASE_PATH`가 `/저장소명`으로 자동 설정됩니다.
4. 배포가 끝나면 `https://<아이디>.github.io/<저장소명>/` 으로 접속합니다. 음성 실험 페이지는 화면 링크가 없으므로 `/lab/speech/` 주소로 직접 엽니다.
5. 저장소 이름이 `<아이디>.github.io` 인 사용자 사이트라면 워크플로의 `NEXT_PUBLIC_BASE_PATH` 값을 빈 값으로 바꿉니다.

### 검색·공유(SEO) 메모
- 공유 카드·sitemap 의 절대 주소는 빌드 변수 `NEXT_PUBLIC_SITE_URL` 로 정해집니다. 워크플로가 `actions/configure-pages` 의 `base_url`(예: `https://<아이디>.github.io/<저장소명>/`)을 자동으로 넣으므로 따로 등록할 값은 없습니다. 로컬에서는 비어 있으면 `http://localhost:3000` 으로 봅니다.
- 카카오톡 공유 이미지를 직접 만든 것으로 바꾸려면 `public/og.png`(1200×630, 2MB 이하)를 덮어쓰면 됩니다. 카카오톡은 이미지를 캐시하므로, 바꾼 뒤에는 [카카오 디벨로퍼스 도구](https://developers.kakao.com/tool/clear/og)에서 캐시를 지워야 바로 반영됩니다.
- `robots.txt` 는 하위 경로 배포(`/<저장소명>/robots.txt`)에서는 크롤러가 읽는 위치(호스트 루트)가 아닙니다. 색인을 본격적으로 관리하려면 사용자 사이트(`<아이디>.github.io`)나 별도 도메인이 필요합니다. 그 전에는 Google Search Console 에 `sitemap.xml` 주소를 직접 등록하세요.

## 한눈에 보기
| 항목 | 내용 |
|---|---|
| 학습 범위 | 어휘(퀴즈 3종) + 복습(SRS) + 문장 따라 말하기 + 문장 만들기 |
| 복습 | 사용자별 간격 반복(SRS) |
| 게임화 | XP, 연속 출석, 주간 친구 랭킹, 친구 관리(상한 30명) (1:1 대결·리그는 이후 후보) |
| 목적·트랙 | 학습 목적 5종(일상 회화·여행 회화·단어 공부·비즈니스·시험 대비), 콘텐츠 트랙 4종(daily·travel·business·exam). 일본어는 구조만 대비 |
| 플랫폼 | 모바일 우선 웹(PWA), 갤럭시·아이폰 모두 지원 |
| 기술 | TypeScript, Next.js(정적 export), Supabase(Postgres, 카카오 로그인) — 기존 토이 프로젝트와 공유, `ssong_` 접두어 |
| 호스팅 | 초기 GitHub Pages(퍼블릭 저장소) → 도메인 구입 후 Cloudflare Pages |
| 테마 | 라이트(기본) / 다크 / 시스템, 메인 색 버터 옐로 `#FFC83D` |

## 문서 안내
| 문서 | 내용 |
|---|---|
| `GUIDELINES.md` | 프로젝트 지침 전체 (기획 대화의 지침 사본, 기준일 2026-11-30. 이후 확정된 내용은 `docs/01-decisions.md` 가 기준) |
| `CLAUDE.md` | Claude Code가 항상 따르는 개발 규칙 |
| `docs/00-overview.md` | 프로젝트 개요 |
| `docs/01-decisions.md` | 결정 로그 (확정 사항과 이유) |
| `docs/02-architecture.md` | 기술 구조, 현재 폴더 구조, 외부 서비스 제약 |
| `docs/03-roadmap.md` | 마일스톤 M0~M6, 상태와 완료 기준 |
| `docs/04-design-system.md` | 색·테마·레이아웃 규칙 |
| `docs/05-prompt-templates.md` | 프롬프트·보고 형식 |
| `docs/06-open-issues.md` | 미정 사항과 리스크 |
| `docs/07-invite-codes.md` | 초대 코드 발급·조회 SQL (총괄용, 휴면) |
| `docs/m1a-manual-checklist.md` | M1-A 로그인·가입 수동 검증 체크리스트 |
| `docs/m1b0-manual-checklist.md` | M1-B-0 게스트 온보딩·이관·실기기 수동 검증 체크리스트 |
| `docs/m1b1-manual-checklist.md` | M1-B-1 폰트·오늘의 학습 수동 검증 체크리스트 |
| `docs/m2-manual-checklist.md` | M2 복습·서버 판정·홈 대시보드 수동 검증 체크리스트 |
| `docs/prompts/M0.md` | M0 인수·검증 프롬프트 (Claude Code에 전달) |
| `docs/m0-test-report.md` | M0 실기기 테스트 보고서 틀 (사용자가 채움) |

## 작업 방식
총괄(사용자) ↔ 기획자(Claude 대화) ↔ 개발(Claude Code)의 3자 체제입니다. 기획자가 최초 뼈대와 프롬프트를 만들고, 사용자가 Claude Code에 전달하면, Claude Code가 구현·검증해 보고하고, 기획자가 보고를 검토합니다. 자세한 내용은 `GUIDELINES.md` 2번과 `docs/05-prompt-templates.md`를 보세요.

## 보안 주의
저장소가 퍼블릭이므로 비밀 키를 절대 커밋하지 않습니다. 클라이언트에는 Supabase 공개용(anon) 키만 쓰고, 데이터 보호는 RLS(Row Level Security)로 합니다. `.env*` 파일은 `.gitignore`에 있고 `.env.example`만 커밋합니다.
