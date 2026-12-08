# 02. 기술 구조

## 전체 구성 (초기)
```
[사용자 폰 브라우저 / 홈 화면 PWA]
        │  정적 파일 (HTML/JS/CSS)
        ▼
[GitHub Pages]  ← GitHub Actions가 Next.js를 정적 export 해서 배포
        │
        │  브라우저에서 직접 호출 (공개용 anon 키)
        ▼
[Supabase]  Postgres(RLS) + Auth + (필요 시) Edge Functions
```
- 서버에서 도는 우리 코드는 없다. 화면은 브라우저에서 돌고, 데이터와 서버 로직은 Supabase가 맡는다.
- M1-A부터 Supabase를 연동한다. Supabase 프로젝트는 총괄의 기존 토이 프로젝트를 같이 쓰며, 쏭스피킹 객체는 전부 `ssong_` 접두어를 붙인다(D-032, CLAUDE.md 8. 공유 DB 규칙).

## 기술 선택
| 영역 | 선택 | 메모 |
|---|---|---|
| 언어 | TypeScript(strict) | 프론트와 서버 로직(Edge Functions) 모두 TS, DB는 SQL |
| 프레임워크 | Next.js(App Router) + React | `output: 'export'`로 정적 배포 |
| 패키지 매니저 | npm | |
| 백엔드 | Supabase | 표준 Postgres라 필요하면 이전 가능 |
| PWA | 수동 구현(manifest + 최소 service worker) | 라이브러리는 정적 export와 충돌 가능성이 있어 보류 |
| 호스팅 | GitHub Pages → (도메인 구입 후) Cloudflare Pages | |

## 현재 폴더 구조 (M10-A 기준, 2026-12-08)
```
src/
  app/
    layout.tsx           AuthProvider 로 전체를 감싼다
    page.tsx             / 메인(랜딩) — 로그인 여부와 관계없이 항상 소개 화면. 히어로 [시작하기]가 상태별 목적지(비로그인 /welcome/, 가입 전 /onboarding/, 가입 완료 /home/)로 보낸다
    welcome/             /welcome/ 시작 방식 선택: 카카오로 시작 / 게스트로 먼저 해 보기(하던 중이면 이어서)
    auth/callback/       /auth/callback/ OAuth 복귀(코드 교환) + 오류 안내
    onboarding/          /onboarding/ 닉네임 가입(자유 가입)
    (app)/               로그인·가입을 마친 사용자 영역(라우트 그룹, URL 에는 안 붙음). layout = AppShell
      home/              /home/ 오늘의 학습 체크리스트(4항목) + 연속 출석·XP + 단어 학습 카드 + 오늘의 복습 + 학습 현황(누적·레벨별) + 12주 잔디 + 내 학습 설정
      learn/             /learn/ 학습 탭(카드 5개: 단어 학습 / 철자 쓰기 / 문장 퀴즈 / 말하기 연습 / 문장 만들기), learn/session/ 오늘의 학습 세션(탭 숨김), learn/spelling/ 철자 쓰기 세션(탭 숨김), learn/sentence-quiz/ 문장 퀴즈 세션(탭 숨김), learn/speaking/ 말하기 연습 세션(탭 숨김), learn/build/ 문장 만들기 세션(탭 숨김)
      review/            /review/ 복습 탭([단어 | 문장] 전환, 대기 수·[복습 시작]), review/session/ 단어 복습 세션(탭 숨김), review/sentences/ 문장 복습 세션(탭 숨김)
      ranking/           /ranking/ 이번 주 친구 랭킹 + 내 친구 코드 + 친구 추가
      me/                /me/ 내 정보(닉네임, 설정 요약, 효과음, 테마, 로그아웃), me/settings/ 학습 설정(첫 설정 겸용)
    start/               게스트 온보딩: / (언어), purpose/, level/, test/(짧은 테스트), taste/(맛보기), done/(종료)
    lab/speech/          음성 실험 페이지(M0 진단용. 화면 링크 없음, 주소로만 접근)
    legal/               /legal/terms/ 이용약관, /legal/privacy/ 개인정보 처리방침 (랜딩 최하단에서 연결)
    manifest.ts, icon.png, apple-icon.png
    sitemap.ts, robots.ts  검색 엔진용 sitemap.xml / robots.txt (정적 생성)
    fonts.ts             next/font/local 로 메이플스토리 OTF(src/fonts/) 로드 → --font-maplestory
  components/            Icons, ThemeToggle, RegisterServiceWorker, BrandSymbol(심볼 로고 이미지), ConfirmDialog(확인 팝업), Avatar(아바타 12종 SVG + 렌더 테스트)
  features/
    auth/                AuthProvider(세션·프로필 Context), useAuthGate/useRequireAuth(화면 분기),
                         Landing, AuthCallback, Onboarding, components(카카오 버튼, 로딩, 오류)
    guest/               게스트 온보딩 화면(steps, PlacementTest, Taste, GuestDone, StepLayout, Flags),
                         storage(localStorage 저장소 훅), useGuestGate(가드), routes, migrate(로그인 후 이관), useTts
    settings/            api.ts — ssong_user_settings 조회, ssong_save_settings RPC 호출
    app/                 AppShell(가드·설정 컨텍스트·하단 탭), Home(오늘의 학습·복습·현황·잔디·설정), pages(학습 탭·복습 탭·내 정보·설정), sound(효과음·XP 획득음)
    learn/               StudySession(새 단어·복습 세션 시작과 상태별 화면), SessionRunner(카드 → 퀴즈(유형별 문제: 뜻 고르기·단어 고르기·예문 빈칸) → 제출 → 서버 판정 결과·다음 복습 예정, 두 종류 공용), StudySettingTag, api(시작·제출 RPC)
    sentence-quiz/       SentenceQuizCard(학습 탭 카드), SentenceQuizSession(kind = quiz | review 공용: 시작·상태별 화면 → 보기 누르면 서버 판정·정답 표시 → 마감 → 결과·XP·상한 안내·틀린 문장 복기), api(시작 2종·답변·마감 RPC)
    spelling/            SpellingCard(학습 탭 카드), SpellingSession(시작·상태별 화면 → 뜻 + 밑줄 칸 + 입력칸(자동완성·자동 대문자·자동 교정·맞춤법 검사 끔, Enter 제출) → 서버 채점·정답 표시 → 마감 → 결과·XP·상한 안내·틀린 단어 복기) + 렌더 테스트, api(시작·답변·마감 RPC)
    build/               BuildCard(학습 탭 카드), BuildSession(시작·상태별 화면 → 문항별 조각 조립 → 서버 판정·정답 표시 → 마감 → 결과·XP·상한 안내), api(시작·답변·마감 RPC)
    speaking/            SpeakingCard(학습 탭 카드), SpeakingSession(시작·상태별 화면 → 문장별 듣기·말하기·표시용 추정 점수 → 제출 → 서버 채점 결과·XP·상한 안내, 자기 평가 모드), api(시작·제출 RPC)
    dashboard/           api(ssong_get_dashboard 호출·useDashboard), DashboardCards(연속 출석·XP, 복습 카드(단어·문장·홈 합산), 학습 현황, 12주 잔디)
    today/               api(ssong_get_today_progress 호출·useTodayProgress), TodayChecklistCard(홈 상단 "오늘의 학습" 체크리스트: 진행률·항목 4줄·[이어서 하기]. 읽기 실패 시 카드만 숨김) + 렌더 테스트
    ranking/             api(랭킹·친구 코드·친구 추가·친구 삭제 RPC), RankingTab(순위표 = 친구 목록, 줄마다 아바타·[삭제]+확인 팝업, 코드 복사, 코드 입력·상한 안내)
    profile/             api(닉네임 변경·아바타 저장 RPC), ProfileCards(내 정보 상단 아바타+닉네임, 닉네임 변경 흐름, 아바타 12칸 격자)
    speech-lab/          SpeechLab.tsx (음성 실험 화면, 진단에 인앱 여부·AudioContext 상태 포함)
    inapp/               InAppNotice(카카오톡 인앱일 때만: 랜딩·홈 위 안내 띠, 로그인 버튼 옆 한 줄 안내, useIsKakaoInApp)
    legal/               LegalDoc(약관·방침 공통 틀), constants(서비스명·시행일·문의 창구)
  lib/
    auth/signup.ts       닉네임 검증·가입 결과 코드(순수 함수, DB 규칙과 동일) + 단위 테스트. 초대 코드 함수는 미사용(초대제 복귀용)
    supabase/client.ts   Supabase 브라우저 클라이언트 단일 인스턴스(공개 env 2개만 사용, 없으면 null)
    onboarding/options.ts 언어·목적·수준 식별자와 문구 (DB 검증 목록과 동일)
    guest/state.ts       게스트 상태 스키마(버전 1)·파싱·단계 판단·이관 대기 값 + 테스트
    site.ts              사이트 제목·설명·키워드·배포 주소(NEXT_PUBLIC_SITE_URL)와 공유 카드(OG) 공통값
    placement/           레벨 테스트: staircase.ts(PlacementAlgorithm 인터페이스 + 계단식 구현), questions.ts(출제·보기·형식 검사) + 테스트
    taste/content.ts     맛보기 형식 검사, 폴백 규칙(resolveTasteKey), 퀴즈 생성 + 테스트
    settings/settings.ts 서버 설정 행 파싱, 저장 결과 코드, 저장 후 복귀 경로(?from=home|learn → /home/·/learn/, 허용 목록 고정)
    learn/               config.ts(DAILY_NEW_WORDS·REVIEW_SET_SIZE), session.ts(시작·제출 응답 해석, 보기 번호 제출 데이터), schedule.ts(다음 복습 예정 요약), day.ts(KST 날짜), display.ts, wordSeed.ts + 테스트
    dashboard/           dashboard.ts(대시보드 응답 해석, 잔디 4단계·12주 배치) + 테스트
    gamification/        gamification.ts(XP·연속 출석·랭킹·친구 코드·친구 추가·삭제 응답 해석, 안내 문구, 인원 상한 안내, 코드 입력 정리) + 테스트
    content/validate.ts  콘텐츠 집필 규칙 검사(글자 종류·길이·트랙·전역 유일성·레벨별 개수) + 테스트, 실제 파일 검사 테스트
    profile/profile.ts   아바타 12종 목록·색·모양, 닉네임 변경·아바타 응답 해석, 쿨다운 표시 계산, 안내 문구 + 테스트
    random.ts            난수 주입(Rng), 섞기, 시드 난수(테스트용)
    basePath.ts          하위 경로 환경변수
    inapp.ts             카카오톡 인앱 판정(user agent), 외부 열기 주소(같은 origin·basePath 아래만 허용), 듣기 불가 문구 + 테스트
    theme.ts             테마 저장·적용, 첫 렌더용 인라인 스크립트
    sentenceQuiz/        session.ts(문장 퀴즈·문장 복습 시작·답변·마감 응답 해석, 보기 표시 상태, 이어하기 위치, 복기 목록, 상한 문구) + 테스트
    spelling/            session.ts(철자 쓰기 시작·답변·마감 응답 해석, 입력 확인(빈 입력·길이·한글 안내), 밑줄 칸 채우기, 이어하기 위치, 복기 목록, 상한 문구) + 테스트
    build/               session.ts(문장 만들기 시작·답변·마감 응답 해석, 조각 놓기·빼기·확인 활성화, 상한 문구) + 테스트
    similarity/          문장 일치율(순수 함수, 말하기 실험 화면용) + 단위 테스트
    speaking/            score.ts(채점 미리보기: 정규화·LCS 점수, 서버 ssong_speaking_score 와 같은 규칙), scoreVectors.json(서버·화면 공용 테스트 벡터), session.ts(시작·제출 응답 해석, 제출 데이터, 음성 인식 오류 안내, 상한 문구), sentenceSeed.ts + 테스트
    speech/              SpeechProvider 인터페이스, 브라우저 구현(TTS 3초 무응답 → no-response 실패), 진단, 리포트 텍스트 + 테스트
  styles/                tokens.css(디자인 토큰, 카카오 버튼 전용 --kakao-*, 팝업 막 --color-scrim, 아바타 색 --color-avatar-*), globals.css, tokens.contrast.test.ts(아바타 대비 확인)
content/                 정적 학습 콘텐츠(빌드 때 번들, 서버 요청 없음). tsconfig 별칭 @content/*
  placement/en.json      레벨 테스트 문항 풀 (+ index.ts 등록)
  taste/{lang}/{purpose}/{level}.json  맛보기 세트 (+ index.ts 등록, 누락은 테스트가 잡음)
  words/{lang}/{level}.json  로그인 학습용 단어(영어 918개) → npm run seed:words 로 SQL 생성
  sentences/{lang}/{level}.json  말하기 연습·문장 만들기·문장 퀴즈 공용 문장(key, sentence, translation, tracks[], 영어 600개) → npm run seed:sentences 로 SQL 생성
scripts/gen-word-seed.mjs 단어 시드 SQL 생성(로컬 전용, DB 접속 없음. Node 타입 제거 실행으로 src/lib/learn/wordSeed.ts 사용)
scripts/gen-sentence-seed.mjs 문장 시드 SQL 생성(같은 방식, src/lib/speaking/sentenceSeed.ts 사용)
scripts/validate-content.mjs 콘텐츠 집필 규칙 검사(npm run validate:content, src/lib/content/validate.ts 사용)
scripts/db-snapshot.mjs  공유 DB 읽기 전용 스냅샷(npm run db:snapshot). 적용 전후 비교용. DATABASE_URL 은 환경변수에서만 읽고 출력하지 않는다. 앱 번들·정적 export·CI 와 무관
supabase/migrations/     DB 마이그레이션 SQL (ssong_ 객체만)
supabase/tests/          DB 테스트(PGlite 메모리 DB에 마이그레이션 적용 후 RPC·RLS 확인, npm test 에 포함)
public/                  sw.js, icons/, images/(symbol_logo.png 앱 아이콘 원본, ssong_logo.png→.webp 화면 로고, character_image.png→.webp 랜딩 히어로 캐릭터), og.png(공유 카드), .nojekyll
scripts/gen-icons.mjs    이미지 산출물 생성(npm run icons): 앱 아이콘 5개, 로고 WebP, 히어로 캐릭터 WebP(투명 여백 자름 + 눈 반짝임 같은 안쪽 투명 구멍을 흰색으로 채움)
scripts/gen-og-image.mjs 공유 카드 이미지 public/og.png 생성 (npm run og:image)
.github/workflows/deploy.yml
```
사용 버전: Next 16.4.x, React 19.3.x, TypeScript 5.9.x, ESLint 9.39.x, Vitest 5.1.x, @supabase/supabase-js 2.120.x, @electric-sql/pglite 0.6.x(개발용, DB 테스트), pg 8.23.x(개발용, DB 스냅샷 스크립트 전용 — 앱 코드에서 쓰지 않는다), Node 22.12 이상.

## 인증 흐름 (M1-A)
```
[랜딩 /] --카카오로 시작하기--> signInWithOAuth(kakao, PKCE, scopes: profile_nickname profile_image)
   → 카카오 동의 → Supabase(/auth/v1/callback) → [/auth/callback/?code=…]
   → exchangeCodeForSession(code) → 세션 저장(localStorage)
   → ssong_profiles 에서 본인 행 조회(RLS)
        ├ 없음 → [/onboarding/] 닉네임 → rpc ssong_register → ok → [/home/]
        └ 있음 → [/home/]
```
- 모든 판단은 클라이언트에서 한다(정적 export: 미들웨어·SSR 없음). 랜딩(`/`)은 자동 이동하지 않고 항상 소개를 보여 준다(히어로에는 [시작하기] 하나만 둔다. 카카오 로그인·게스트 선택은 `/welcome/`에서 한다). 그 밖의 화면은 정적 HTML의 첫 화면이 "불러오는 중"이다.
- 인증 상태는 `AuthProvider`(React Context)가 `onAuthStateChange`를 구독해 제공한다. 상태: `misconfigured`(env 없음) / `loading` / `signedOut` / `signedIn`(+ 프로필 `loading`/`none`/`ready`/`error`).
- 화면 분기는 `routeForAuth()` 한 곳에서 정한다: 비로그인 → `/`, 가입 전 → `/onboarding/`, 가입 완료 → `/home/`. 보호 페이지는 `useRequireAuth()`를 쓴다. 랜딩은 이 분기를 쓰지 않는다.
- 반응형: 960px 이상(PC)은 랜딩이 2단 히어로·3열 카드, 로그인 영역은 주요 메뉴가 왼쪽 사이드바(240px)·본문 최대 640px. 그 미만(모바일)은 480px 한 줄 + 하단 탭. 같은 마크업을 `globals.css` 미디어 쿼리로 배치만 바꾼다.
- 복귀 주소는 `origin + NEXT_PUBLIC_BASE_PATH + /auth/callback/`. Supabase Redirect URLs 허용 목록에 로컬·배포 주소를 모두 등록해야 한다(등록이 없으면 Supabase가 Site URL, 즉 토이 프로젝트 주소로 보낸다).
- 클라이언트 env는 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` 두 개뿐. 비어 있으면 앱은 죽지 않고 랜딩에 안내를 띄운다.

## 게스트 온보딩 흐름 (M1-B-0)
```
[랜딩 /] --시작하기--> /welcome/ --게스트로 시작하기--> /start/ 언어 → /start/purpose/ → /start/level/ ─┬─ 카드 선택 ──────────────┐
                                                    └─ /start/test/ (8문항) → 추천 → ┤ (건너뛰기·직접 고를래요 → level)
                                                                                      ▼
                         /start/taste/ 카드 5 → 퀴즈 5 → 결과 ─┬─ 카카오로 계속하기 → (M1-A 흐름) → /onboarding/ → /home/
                                                               └─ 나중에 할게요 → /start/done/
```
- 게스트 상태는 localStorage `ssong_guest_v1` = `{version:1, lang, purpose, level, tasteDone, updatedAt}`. 접근은 try/catch, 실패하면 탭 메모리로 대체. `useSyncExternalStore`로 읽어 정적 HTML 첫 렌더(저장소 없음)와 충돌하지 않는다.
- 각 단계는 별도 정적 경로라 새로고침·브라우저 뒤로 가기가 자연스럽다. `useGuestGate`가 (1) 로그인 상태면 홈/온보딩으로, (2) 앞 단계 미선택이면 그 단계로 보낸다.
- 게스트 흐름은 Supabase 요청이 없다(세션 유무는 localStorage에서 판단, 콘텐츠는 번들).
- 이관: `ssong_register`가 `ok`면 `ssong_save_settings` 호출 후 선택값 삭제(맛보기 완료 표시는 유지). 홈은 서버 설정을 읽어 (a) 서버 설정이 있으면 대기 값만 버리고(기존 회원, 덮어쓰지 않음) (b) 없고 대기 값이 완전하면 저장(가입 직후 이관 실패 재시도).
- 레벨 테스트 알고리즘은 `PlacementAlgorithm`(`nextLevel(history)`, `result(history)`) 뒤에 있어 교체 가능. 현재: 시작 Lv2, 정답 +1/오답 −1(0~5), 8문항, 결과 = 마지막 4문항 출제 레벨 평균 내림.
- 맛보기 폴백: `(목적, 레벨)` → 같은 레벨 `daily` → 가장 가까운 낮은 레벨 `daily` → 없으면 "준비 중" 화면. 폴백은 개발 콘솔에만 기록.

## 오늘의 학습 흐름 (M1-B-1)
```
/home/ [학습 시작] → /learn/session/
  → rpc ssong_start_session(DAILY_NEW_WORDS)   서버: 설정(lang, level, purpose)으로 신규 단어 선정 → 세션 저장
       ├ ok        → 카드 N장(TTS) → 뜻 고르기 N문제(보기: 같은 레벨 먼저, 모자라면 가까운 레벨) → [결과 보기]
       │              → rpc ssong_submit_answers(session_id, [{word_id, is_correct}])  서버: 세션 단어와 정확히 일치·1회만 → 로그 저장
       │                (M1 당시 형식. M2-A 부터 [{word_id, choice}] + 서버 판정, 아래 참고)
       │              → 결과(정답 수, 틀린 단어) → [한 세트 더] / [홈으로]
       ├ exhausted → "준비된 단어를 모두 학습했어요" + 수준·목적 바꾸기 (단어는 있으나 모두 학습)
       ├ no_content → "이 수준의 단어는 준비 중이에요" + 수준·목적 바꾸기 (이 lang·level 단어 0건)
       └ no_settings → /me/settings/
```
- 새로고침: 서버가 "설정 변경 이후 만든 12시간 이내 미제출 세션"을 다시 돌려준다(`resumed`). 화면은 같은 단어로 첫 카드부터 다시 시작한다(진행 위치는 저장하지 않음).
- `AppShell`(`(app)/layout.tsx`)이 로그인 가드, 서버 설정 로드(게스트 값 이관 포함), 설정 없음 → `/me/settings/` 이동, 하단 탭을 맡는다. 탭 이동 사이에 설정을 다시 읽지 않는다.
- 오늘 학습 수: `ssong_study_logs`를 **한국 시간(KST, UTC+9) 자정** 이후로 센다(`src/lib/learn/day.ts`, 기기 시간대와 무관, 본인 행만 RLS).
- 게스트 값 이관: `AppShell`이 `loadSettingsAndMigrateGuest`(M1-B-0에서 만든 함수)로 서버 설정을 읽는다. 서버 설정이 없고 게스트 대기 값이 완전하면 저장(가입 직후 이관 실패 재시도), 서버 설정이 있으면 덮어쓰지 않고 대기 값만 버린다.
- 효과음: Web Audio로 짧은 음을 만든다(파일 없음). 정답·오답 버튼 클릭 안에서만 재생(iOS 자동 재생 제한).

## 복습·서버 판정·대시보드 흐름 (M2-A, 적용됨 2026-12-02)
```
새 단어: rpc ssong_start_session(10) → 서버: 단어 선정 + 문제 만들기(보기 4개·정답 위치) → 세션.quiz 에 저장
         (M2 는 ssong_build_quiz, M2-B 부터는 ssong_build_typed_quiz. 옛 함수는 2026-12-04 삭제됨 — D-067)
         응답: words(카드) + questions[{word_id, word, choices}]  ← 정답 표시 없음
복습:    rpc ssong_start_review(10)  → 서버: ssong_user_words 중 due_at ≤ 지금, 상자 낮은 순 → due 오래된 순, 최대 10개
         응답: words 없음(뜻 미노출) + questions / 대기 0이면 empty
제출:    rpc ssong_submit_answers(session_id, [{word_id, choice}])
         → 서버: 저장된 정답과 비교해 판정 → ssong_study_logs(choice 포함) + ssong_user_words(ssong_srs_next) → 결과(문제별 정답·상자·다음 복습 시각)
         이미 제출한 세션 → already_submitted + 저장된 결과(기록 중복 없음)
홈:      rpc ssong_get_dashboard() → 오늘 학습 수, 복습 대기, 누적, 레벨별, 12주 잔디 (모두 서버 집계, KST)
```
- 간격 반복은 상자 0~5: 0 = 바로(다음 복습 세트), 1 = 1일, 2 = 3일, 3 = 7일, 4 = 14일, 5 = 30일. 맞히면 +1(최대 5), 틀리면 0. 1일 이상은 한국 날짜 + 간격일의 0시(KST)부터 대상. **교체 단위는 SQL 함수 `ssong_srs_next(box, is_correct, now)` 하나**(FSRS 등으로 바꿀 때 이 함수와 필요한 열만 바꾼다). 클라이언트에는 SRS 계산이 없다.
- 새 단어 세트는 카드에서 뜻을 이미 보여 주므로 화면이 고르는 즉시 정오를 표시한다(표시용, 기록은 서버 판정). 복습 세트는 정답을 모르므로 [다음]까지 선택을 바꿀 수 있고 정오는 결과 화면에서 보여 준다.
- "학습한 단어 수"(오늘·잔디)는 그날 학습·복습한 **서로 다른 단어 수**다. 누적·레벨별·복습 대기는 현재 설정 언어 기준.

## 퀴즈 유형 (M2-B, 적용됨 2026-12-02: `20261208000000_ssong_quiz_types.sql`)
```
시작(새 단어·복습): 단어마다 ssong_pick_quiz_type(종류, 상자, 빈칸 가능 여부, 난수) → ssong_build_question(단어, 유형) → 세션.quiz
  문제: {word_id, type, choices, answer, sentence(빈칸만)} — answer 는 서버에만
  응답 questions: meaning_choice {word, choices} / word_choice {meaning, choices} / sentence_blank {sentence, sentence_ko, choices}
제출: 판정은 그대로(고른 번호 = 저장된 정답 번호). ssong_study_logs.quiz_type 에 실제 유형 저장
```
- 비율(상수는 `ssong_pick_quiz_type` 한 곳): 새 단어 40/30/30(뜻/단어/빈칸), 복습 상자 0~1은 70/15/15, 상자 2 이상은 같은 비율. 빈칸을 만들 수 없는 단어는 빈칸을 빼고 남은 비율로 고른다.
- 빈칸: 예문에 단어가 철자 그대로(대소문자 무시, 단어 단위) 있을 때만 `____`로 가린다. 활용형은 추정하지 않는다. 실제 DB 기준(2026-12-03 읽기 확인) **단어 618개 중 579개**가 빈칸을 만들 수 있었다(`ssong_blank_example(example, word) is not null` 인 행 수 = 퀴즈 유형 선택이 쓰는 것과 같은 기준. 레벨별 Lv0 99/100, Lv1 98/100, Lv2 91/100, Lv3 88/100, Lv4 91/100, Lv5 112/118). M8-A 콘텐츠(918개)를 **JSON 에 같은 규칙을 적용해 계산하면 918개 중 879개**(Lv0 149/150, Lv1 148/150, Lv2 141/150, Lv3 138/150, Lv4 141/150, Lv5 162/168)이고, 신규 300개는 예문에 원형을 그대로 넣어 전부 가능하다 — **시드 적용 후 DB 조회로 재확인 예정**. 적용 당시 600개 시점에는 561개였다.
- 단어 보기의 오답: 같은 언어의 다른 단어 중 레벨이 가까운 순, 정답과 같은 단어(대소문자 무시)·같은 뜻 단어 제외.
- 이전 세션(문제에 type 없음)은 서버·화면 모두 meaning_choice 로 처리한다. 화면은 type 없는 응답도 읽으므로 화면을 먼저 배포해도 된다.

## XP·연속 출석·친구 랭킹 흐름 (M3-A, 적용됨 2026-12-02)
```
제출:   rpc ssong_submit_answers → (M2와 같이 판정·기록) + ssong_xp_for(정답 수) → ssong_xp_events(correct, set_bonus)
        응답에 xp_correct·xp_bonus·xp_total 추가. 재제출(already_submitted)은 저장된 XP 를 그대로 돌려준다
홈:     rpc ssong_get_dashboard → + today_xp, week_xp, streak, attended_today
랭킹:   rpc ssong_get_weekly_ranking → {week_start, friend_count, friend_limit, entries[{rank, nickname, avatar_key, xp, streak, is_me}]}
        (friend_limit 은 M5-A, avatar_key 는 M5-B 에서 추가)
전체 랭킹: rpc ssong_get_global_ranking → {week_start, total_ranked, entries[{rank, nickname, avatar_key, weekly_xp, streak, is_me}](상위 50),
        me{rank|null, weekly_xp, streak, nickname, avatar_key, public}}  (M7-A)
        rpc ssong_get_ranking_public → {public} / rpc ssong_set_ranking_public(bool) → {public}  (M7-A)
친구:   rpc ssong_get_friend_code(없으면 생성) / rpc ssong_add_friend(code) → ok·invalid_code·self·already_friends·friend_limit·too_many_attempts·…
        rpc ssong_remove_friend(nickname) → ok·not_found (M5-A, 양쪽 행 함께 삭제)
프로필: rpc ssong_change_nickname(nickname) → ok(+next_change_at)·cooldown(+next_change_at)·invalid_nickname·nickname_taken·same_nickname (M5-B, 7일 1회)
        rpc ssong_set_avatar(key) → ok·invalid_avatar (M5-B, 허용 목록 a01~a12)
        읽기는 기존대로 ssong_profiles 본인 행 조회(RLS): nickname, avatar_key, nickname_changed_at
```
- XP 값은 `ssong_xp_for` 하나(정답당 10, 세트 보너스 20). 0XP 행은 만들지 않는다. `(session_id, kind)` 유니크.
- 연속 출석(`ssong_streak`): 출석일 = 세트 보너스 기록이 있는 한국 날짜(M3 당시. M4 에서 말하기 제출, M6-A 에서 문장 만들기 세트 완료가 출석에 더해졌다). 기준일 = 오늘 출석했으면 오늘, 아니면 어제. 기준일부터 거꾸로 빠짐없이 이어진 날 수.
- 주간 랭킹(`ssong_weekly_ranking`): 이번 주 월 0시(KST, `ssong_week_start`)부터의 XP 합. 정렬 = XP 내림차순 → 마지막 XP 시각 오름차순 → 닉네임. 초기화 작업 없이 기간으로 집계한다(pg_cron 불필요).
- M7-A 부터 주간 합산·정렬은 공용 내부 함수 `ssong_weekly_rank_rows(user_id[], now)` 한 곳에 있고, 친구 랭킹과 전체 랭킹이 그것을 같이 쓴다(두 화면의 규칙이 어긋날 수 없다).
- 다른 사용자에게 보이는 값은 닉네임·이번 주 XP·연속 출석뿐(user_id 를 응답에 넣지 않는다). 테이블은 모두 본인 행만 조회.
- 화면은 XP·연속 출석 필드가 없으면(M3 적용 전 서버) 해당 카드만 숨긴다.

## 말하기 연습 흐름 (M4, 적용됨 2026-12-02: `20261210000000_ssong_speaking.sql` + 시드 `20261211000000_ssong_sentences_seed.sql`)
```
시작: rpc ssong_start_speaking() → 설정(레벨·목적) 기준 10문장(목적 트랙 → 모자라면 같은 레벨 daily, 미시도 우선, vocab 은 레벨 전체)
      세션(items: 정답 문장 포함) 저장 → {session_id, resumed, sentences[{id, sentence, translation}], pass_score, daily_cap, today_speaking_xp}
화면: 문장마다 [듣기] (TTS) → [말하기] (STT, 15초 뒤 자동 종료·무응답 처리) → 표시용 추정 점수(src/lib/speaking/score.ts)
      음성 인식 미지원·권한 거부 → 자동 자기 평가([됐어요]/[다시 해볼래요]). 직접 전환도 가능
제출: rpc ssong_submit_speaking(session_id, [{sentence_id, mode:'stt', transcript|null, attempts} | {sentence_id, mode:'self', self_passed, attempts}])
      → 서버 채점(ssong_speaking_score) → ssong_speaking_results(점수·통과·시도 수만, transcript 저장 안 함)
      → XP(ssong_speaking_rules: 음성 통과 15, 자기 평가 통과 5, 세트 보너스 20) → 하루 상한 300(KST, ssong_speaking_award: 세트 보너스 먼저, 남은 한도에서 문장 XP, 초과분만 절단)
      → ssong_xp_events(kind 'speaking'·'speaking_bonus', speaking_session_id) → 결과 {total, passed, results, xp_*, capped, …}
      재제출은 already_submitted + 저장된 결과(멱등)
```
- 채점: 아포스트로피 삭제 → 영문·숫자 외 공백 → 소문자 → 0~20 숫자를 영어 단어로 → 단어 LCS / max(두 길이) × 100 반올림, 70 이상 통과. 화면과 서버가 같은 공용 벡터를 통과해야 한다.
- 출석(`ssong_streak` 교체): 단어 세트 보너스(set_bonus) 또는 말하기 세트 제출(상한으로 XP 0 이어도 출석).
- 랭킹·오늘 XP·주간 XP: 모든 XP 기록을 더하므로 말하기 XP 가 그대로 포함된다. 잔디(`ssong_get_dashboard` 교체) = 단어 수 + 말하기 문장 수. 응답 필드 모양은 그대로.
- 문장은 SRS(복습)에 넣지 않는다.

## 문장 만들기 흐름 (M6-A, 적용됨 2026-12-03: `20261217000000_ssong_sentence_build.sql`)
```
시작: rpc ssong_start_build() → 말하기와 같은 선정 규칙(목적 트랙 → 모자라면 daily, 문장 만들기 미응답 문장 우선, 12시간 이어하기)
      문장을 공백으로 나눠 조각(구두점은 붙은 채), 서버가 섞음(서로 다른 조각 2개 이상이면 원래 순서와 다르게)
      → {session_id, resumed, items[{ord, translation, pieces[{id, text}], answered (+답한 문항만 correct, sentence)}], daily_cap, today_build_xp}
      정답 문장·정답 순서는 답하기 전에는 응답에 없다(세션 테이블은 RPC 전용)
답변: rpc ssong_answer_build(session_id, ord, 조각 id 배열) → 순열 검증(아니면 invalid_order, 저장 없음)
      → 판정: 말하기 정규화(ssong_speaking_words) 단어열 비교 → ssong_build_results 저장 → {correct, sentence, translation}
      문항당 한 번만(재전송·재답변은 already_answered + 첫 결과), 12시간 지난 세트는 expired, 마감된 세트는 finished
마감: rpc ssong_finish_build(session_id) → 미응답 문항 오답 기록 → XP(ssong_build_rules: 정답 10, 세트 완료 보너스 20)
      → 하루 상한 300(KST, 문장 만들기만, ssong_speaking_award 로 보너스 먼저) → ssong_xp_events(kind 'build'·'build_bonus', build_session_id)
      재마감은 already_finished + 저장된 결과(멱등)
```
- 세트 완료 = 모든 문항에 답하고 마감. 보너스·출석 조건(단어 세트: 모든 문항에 답해야 제출되고, 제출하면 정답 수와 무관하게 보너스 20).
- 출석(`ssong_streak` 교체): 단어 세트 보너스 또는 말하기 제출 또는 문장 만들기 세트 완료(상한으로 XP 0 이어도 출석).
- 잔디(`ssong_get_dashboard` 교체) = 단어 수 + 말하기 문장 수 + 문장 만들기로 답한 문장 수. 응답 필드 모양은 그대로.
- 소리를 쓰지 않으므로 카카오톡 인앱에서도 끝까지 된다. 정답 문장 듣기(TTS)만 쓸 수 없으면 비활성.

## 문장 퀴즈·문장 복습 흐름 (M9-A, 적용됨 2026-12-04: `20261222000000_ssong_sentence_quiz.sql`)

문장 빈칸 가능 개수(D-072 규칙, PGlite 에 모든 마이그레이션을 적용해 `ssong_squiz_blank(id) is not null` 로 센 값, 2026-12-04): **600개 중 593개**(Lv0 98/100, Lv1 99/100, Lv2 98/100, Lv3 99/100, Lv4 99/100, Lv5 100/100). M9-B-1 신규 230개는 **전부 가능**하다. 빈칸을 만들 수 없는 문장은 뜻 고르기로만 나온다.
```
시작(퀴즈): rpc ssong_start_sentence_quiz() → 문장 만들기와 같은 선정 규칙(목적 트랙 → 모자라면 같은 레벨 daily, 문장 퀴즈 미응답 문장 우선, 12시간 이어하기)
시작(복습): rpc ssong_start_sentence_review() → ssong_user_sentences 중 due_at 이 지난 문장(현재 언어), 상자 낮은 순 → due_at 오래된 순, 최대 10. 없으면 empty
      문항 만들기(ssong_squiz_items): 빈칸을 만들 수 있는 문장 중 무작위 floor(n/2) 개는 빈칸, 나머지는 뜻 고르기
        뜻 고르기: 영어 문장 → 한국어 뜻 4지선다(오답 = 같은 레벨 다른 문장 번역, 서로 다르고 정답과 다름)
        빈칸: 학습 단어를 빈칸으로(ssong_squiz_blank, D-072) + 한국어 뜻 힌트 → 단어 4지선다
      → {session_id, kind, resumed, items[{ord, type, choices, answered, (meaning) sentence | (blank) blank_sentence, translation
                                          + 답한 문항만 choice, answer, correct, sentence, translation}], daily_cap, today_squiz_xp}
      정답 번호·정답 뜻·빈칸 단어는 답하기 전에는 응답에 없다(세션·결과·복습 테이블은 RPC 전용)
답변: rpc ssong_answer_sentence_quiz(session_id, ord, choice) → 범위 검사(아니면 invalid_choice, 저장 없음) → 판정 → ssong_squiz_results 저장
      → 문장 복습 상태 갱신(ssong_srs_next, 단어와 같은 함수) → {choice, answer, correct, sentence, translation}
      문항당 한 번만(already_answered + 첫 결과), 12시간 지난 세트는 expired, 마감된 세트는 finished
마감: rpc ssong_finish_sentence_quiz(session_id) → 미응답 문항 오답 기록(복습 상태는 그대로) → XP(ssong_squiz_rules: 정답 10, 완료 보너스 20)
      → 하루 상한 300(KST, 문장 퀴즈 + 문장 복습 합산, 보너스 먼저) → ssong_xp_events(kind 'squiz'·'squiz_bonus', squiz_session_id)
```
- 단어 SRS 규칙(코드 기준 요약): 단어 세트(새 단어·복습)를 **제출**하면 답한 모든 단어를 `ssong_user_words` 에 upsert 한다. 처음이면 상자 0 기준으로 계산해 맞히면 상자 1(다음날 0시 KST), 틀리면 상자 0(바로). 이후 맞히면 +1(최대 5), 틀리면 0. 간격 0/1/3/7/14/30일. 복습 대상은 `due_at <= now`(현재 언어), 상자 낮은 순 → due_at → 마지막 응답. 단어 복습 XP 는 새 단어와 같고 상한 없음.
- 문장 SRS 는 위 규칙을 그대로 쓰되 저장 시점만 "문항에 답할 때"다(문장 퀴즈는 문항마다 서버에 바로 저장). 답하지 않은 문항은 단어처럼 기록하지 않는다.
- 출석(`ssong_streak` 교체): 문장 퀴즈·문장 복습 세트 완료 마감도 출석. 잔디(`ssong_get_dashboard` 교체) = 단어 + 말하기 + 문장 만들기 + 문장 퀴즈로 답한 문장 수. 응답에 `review_due_sentences` 추가.
- 소리를 쓰지 않으므로 카카오톡 인앱에서도 끝까지 된다.

## 철자 쓰기 흐름 (M10-A, 적용됨 2026-12-08: `20261225000000_ssong_spelling.sql`)
```
시작: rpc ssong_start_spelling() → 단어 선정(ssong_spell_pick): 설정 언어·레벨, 목적 트랙(vocab 은 필터 없음), 영문자로만 된 단어
      순서 = 이미 배운 단어(ssong_user_words 에 상자가 있음) 상자 낮은 순 → 안 배운 단어, 같은 묶음은 무작위
      목적 트랙 단어가 10개보다 적으면 같은 레벨 daily 로 같은 순서로 채움(filled_from_daily), 12시간 이어하기
      → {session_id, resumed, items[{ord, meaning, length, answered + 답한 문항만 correct, word}], daily_cap, today_spell_xp}
      정답 단어는 답하기 전에는 응답에 없다(뜻과 글자 수만). 세션·결과 테이블은 RPC 전용
답변: rpc ssong_answer_spelling(session_id, ord, text) → 범위·빈 입력(공백만)·64자 초과는 invalid_input(저장 없음)
      → 채점 ssong_spell_check: 앞뒤 공백 제거 + 소문자로 맞춘 뒤 철자가 정확히 같으면 정답(부분 점수 없음)
      → ssong_spell_results 에 정답 여부만 저장(입력한 글자는 저장하지 않음) → {correct, word, meaning}
      문항당 한 번만(already_answered + 첫 결과), 12시간 지난 세트는 expired, 마감된 세트는 finished
마감: rpc ssong_finish_spelling(session_id) → 미응답 문항 오답 기록 → XP(ssong_spell_rules: 정답 10, 완료 보너스 20)
      → 하루 상한 300(KST, 철자 쓰기만의 버킷, 보너스 먼저) → ssong_xp_events(kind 'spell'·'spell_bonus', spell_session_id)
```
- SRS 미반영: 단어 복습 상태(`ssong_user_words`)·학습 기록(`ssong_study_logs`)·문장 복습 상태를 읽기만 하고 바꾸지 않는다(D-078).
- 출석(`ssong_streak` 교체): 철자 쓰기 세트 완료 마감도 출석. 잔디(`ssong_get_dashboard` 교체) = 기존 + 철자 쓰기로 답한 서로 다른 단어 수. 대시보드 응답 키는 그대로.
- 홈 "오늘의 학습" 체크리스트(`ssong_get_today_progress`)는 바꾸지 않는다(철자 쓰기는 항목에 없다).
- 소리를 쓰지 않으므로 카카오톡 인앱에서도 끝까지 된다.

## 정적 export 제약 (GitHub Pages)
사용하지 않는 것: API Routes/Route Handlers, SSR, middleware, 서버 액션, `next/image` 서버 최적화(`images.unoptimized: true` 사용).
하위 경로 배포: 프로젝트 사이트 주소가 `https://<아이디>.github.io/<저장소명>/`이므로 `NEXT_PUBLIC_BASE_PATH`로 `basePath`/`assetPrefix`를 제어한다. manifest의 `start_url`/`scope`, service worker 경로, 아이콘 경로도 basePath를 따라야 한다.

## 서버 로직이 필요해질 때 (모두 TS/SQL)
| 상황 | 방법 |
|---|---|
| 유료 음성/AI API 호출(비밀 키 필요) | Supabase Edge Functions 또는 서버 가능한 호스팅(Cloudflare 등)으로 이전 |
| 결제 | 위와 동일 |
| 주간 랭킹 초기화 등 정기 작업 | DB 스케줄러(pg_cron) |
| XP 조작 방지, 복습 일정 기록 | DB 함수(RPC)에서 서버 측 계산 |
| 가입(닉네임 검증·중복) | DB 함수(RPC `ssong_register`). 클라이언트 검사는 안내용 |

## 인터페이스 분리 (교체 가능하게)
```ts
// src/lib/speech — 브라우저 구현을 끼우고, 나중에 유료 API 구현으로 교체
interface SpeechProvider {
  tts: { speak(text: string, lang: string): Promise<void>; cancel(): void };
  stt: { isSupported(): boolean; listen(lang: string): Promise<SttResult> };
}
// 복습 간격(M2-A): 서버 계산 원칙(D-018)에 따라 클라이언트 모듈이 아니라 SQL 함수 하나로 분리했다
// ssong_srs_next(box, is_correct, now) → (box, due_at). FSRS 등으로 바꿀 때 이 함수만 교체
```

## DB 한눈에 보기 (2026-12-08, 마이그레이션 27건 모두 적용)
아래 목록은 마이그레이션 파일과 2026-12-03·2026-12-04 실제 DB 읽기 전용 조회(`begin transaction read only`)로 확인했다. 개별 객체의 자세한 설명은 아래 "데이터 모델"의 단계별 표에 있다.

### 서버 권한 원칙
- 모든 `ssong_` 테이블(25개)은 RLS 가 켜져 있다. 클라이언트(authenticated)가 직접 읽을 수 있는 테이블은 **본인 행 SELECT 정책 1개 + SELECT 권한만** 있는 9개뿐이고, INSERT/UPDATE/DELETE 권한은 어느 테이블에도 없다. anon 은 어떤 테이블도 읽지 못한다.
- 정답·문제·콘텐츠가 든 테이블(세션, 단어, 문장, 트랙)은 정책 없음 + 권한 회수 → 직접 조회 차단, RPC 응답으로만 본다.
- 쓰기와 중요한 계산(정답 판정, XP, 상한, 복습 간격, 출석, 랭킹)은 모두 DB 함수가 한다. 클라이언트용 함수는 전부 `SECURITY DEFINER`, 모든 `ssong_` 함수(85개, 2026-12-08 조회)는 `search_path = ''` 이다. 내부 함수는 PUBLIC·anon·authenticated 실행 권한을 회수한다.

### 테이블 (25개)
| 테이블 | 만든 마이그레이션 | 클라이언트 접근 |
|---|---|---|
| `ssong_profiles` | 20261201000000 | 본인 행 SELECT |
| `ssong_invite_codes` (휴면) | 20261201000000 | 차단 |
| `ssong_user_settings` | 20261202000000 | 본인 행 SELECT |
| `ssong_words` | 20261203000000 | 차단 (R-25, 20261213000000) |
| `ssong_word_tracks` | 20261203000000 | 차단 (R-25, 20261213000000) |
| `ssong_study_sessions` | 20261203000000 | 차단 |
| `ssong_study_logs` | 20261203000000 | 본인 행 SELECT |
| `ssong_user_words` | 20261205000000 | 본인 행 SELECT |
| `ssong_xp_events` | 20261206000000 | 본인 행 SELECT |
| `ssong_friend_codes` | 20261206000000 | 본인 행 SELECT |
| `ssong_friendships` | 20261206000000 | 본인 행 SELECT |
| `ssong_friend_code_failures` | 20261206000000 | 차단 |
| `ssong_sentences` | 20261210000000 | 차단 |
| `ssong_sentence_tracks` | 20261210000000 | 차단 |
| `ssong_speaking_sessions` | 20261210000000 | 차단 |
| `ssong_speaking_results` | 20261210000000 | 본인 행 SELECT |
| `ssong_build_sessions` | 20261217000000 | 차단 |
| `ssong_build_results` | 20261217000000 | 본인 행 SELECT |
| `ssong_squiz_sessions` | 20261222000000 | 차단 |
| `ssong_squiz_results` | 20261222000000 | 차단 |
| `ssong_user_sentences` | 20261222000000 | 차단 |
| `ssong_spell_sessions` | 20261225000000 | 차단 |
| `ssong_spell_results` | 20261225000000 | 차단 |
| `ssong_user_badges` | 20261226000000 | 차단 |
| `ssong_badge_featured` | 20261226000000 | 차단 |

### 함수 (85개 = 클라이언트용 33 + 내부 전용 52)
M10-B(2026-12-08 적용, `20261226000000`)가 더한 함수 7개: 클라이언트용 `ssong_sync_badges()`, `ssong_get_my_badges()`, `ssong_set_featured_badge(text)`, `ssong_mark_badges_seen()` · 내부 전용 `ssong_badge_keys`, `ssong_attendance_days`, `ssong_badge_eval`. 교체: `ssong_streak`(출석일 목록을 `ssong_attendance_days` 로 위임, 결과 불변), `ssong_weekly_ranking`·`ssong_global_ranking`(응답에 `badge_key` 추가만). M10-B 적용 전은 78개(클라이언트용 29 + 내부 전용 49).

M10-A(2026-12-08 적용, `20261225000000`)가 더한 함수 11개: 클라이언트용 `ssong_start_spelling()`, `ssong_answer_spelling(uuid, int, text)`, `ssong_finish_spelling(uuid)` · 내부 전용 `ssong_spell_rules`, `ssong_spell_normalize`, `ssong_spell_check`, `ssong_spell_xp_today`, `ssong_spell_pick`, `ssong_spell_payload`, `ssong_spell_answer_result`, `ssong_spell_result`. 교체: `ssong_streak`, `ssong_get_dashboard`. M10-A 적용 전은 67개(클라이언트용 26 + 내부 전용 41).

아래 표는 M8-A 시점(55개)이다. M9-B-2(2026-12-05 적용)가 더한 함수: 클라이언트용 `ssong_get_today_progress()` 1개(교체·삭제 없음). M9-A(2026-12-04 적용)가 더한 함수: 클라이언트용 `ssong_start_sentence_quiz()`, `ssong_start_sentence_review()`, `ssong_answer_sentence_quiz(uuid, int, int)`, `ssong_finish_sentence_quiz(uuid)` · 내부 전용 `ssong_squiz_rules`, `ssong_squiz_xp_today`, `ssong_squiz_blank`, `ssong_squiz_items`, `ssong_squiz_payload`, `ssong_squiz_answer_result`, `ssong_squiz_result`. 교체: `ssong_streak`, `ssong_get_dashboard`.

| 구분 | 함수 |
|---|---|
| 클라이언트용(authenticated 만 실행, anon 불가) 21개 | 가입·설정: `ssong_register(text)`, `ssong_save_settings(text, text, int)`, `ssong_redeem_invite(text, text)`(휴면, 호출처 없음) · 단어 학습·복습: `ssong_start_session(int)`, `ssong_start_review(int)`, `ssong_submit_answers(uuid, jsonb)` · 홈: `ssong_get_dashboard()` · 말하기: `ssong_start_speaking()`, `ssong_submit_speaking(uuid, jsonb)` · 문장 만들기: `ssong_start_build()`, `ssong_answer_build(uuid, int, int[])`, `ssong_finish_build(uuid)` · 친구·랭킹: `ssong_get_friend_code()`, `ssong_add_friend(text)`, `ssong_remove_friend(text)`, `ssong_get_weekly_ranking()`, `ssong_get_global_ranking()` · 프로필: `ssong_change_nickname(text)`, `ssong_set_avatar(text)`, `ssong_get_ranking_public()`, `ssong_set_ranking_public(boolean)` |
| 내부 전용(실행 권한 회수) 34개 | 규칙 값(교체 단위): `ssong_xp_for`, `ssong_speaking_rules`, `ssong_build_rules`, `ssong_friend_limit`, `ssong_avatar_keys`, `ssong_global_ranking_size` · 계산: `ssong_srs_next`, `ssong_week_start`, `ssong_streak`, `ssong_weekly_rank_rows`, `ssong_weekly_ranking`, `ssong_global_ranking`, `ssong_speaking_words`, `ssong_speaking_score`, `ssong_speaking_award`, `ssong_speaking_xp_today`, `ssong_build_xp_today`, `ssong_nickname_normalize`, `ssong_nickname_valid`, `ssong_nickname_cooldown` · 문제·조각 만들기: `ssong_build_typed_quiz`, `ssong_build_question`, `ssong_pick_quiz_type`, `ssong_blank_example`, `ssong_build_tokens`, `ssong_build_shuffle`, `ssong_ensure_friend_code` · 응답 만들기: `ssong_session_payload`, `ssong_session_result`, `ssong_speaking_payload`, `ssong_speaking_result`, `ssong_build_payload`, `ssong_build_answer_result`, `ssong_build_result` |

### 마이그레이션 (27건 모두 적용됨)
적용일은 이 문서·`docs/03-roadmap.md` 의 적용 기록 기준이다(DB 이력 표에는 적용 시각이 없다).

| 번호 | 내용 | 단계 | 적용일 |
|---|---|---|---|
| 20261201000000 | 가입(초대 코드 + 닉네임), `ssong_profiles`·`ssong_invite_codes` | M1-A | 2026-12-01 |
| 20261201010000 | 자유 가입 `ssong_register` (초대 코드 휴면) | M1-A | 2026-12-01 |
| 20261202000000 | 학습 설정 `ssong_user_settings`·`ssong_save_settings` | M1-B-0 | 2026-12-01 |
| 20261203000000 | 단어·트랙·학습 세션·학습 기록, 오늘의 학습 RPC | M1-B-1 | 2026-12-01 |
| 20261204000000 | 단어 시드 1차 (180개) | M1-B-1 | 2026-12-02 |
| 20261205000000 | 복습(SRS)·서버 정답 판정·홈 대시보드 | M2-A | 2026-12-02 |
| 20261206000000 | XP·연속 출석·친구·주간 랭킹 | M3-A | 2026-12-02 |
| 20261207000000 | 단어 시드 2차 (누적 390) | 콘텐츠 | 2026-12-02 |
| 20261208000000 | 퀴즈 유형(단어 고르기·예문 빈칸) | M2-B | 2026-12-02 |
| 20261209000000 | 단어 시드 3차 (누적 600) | 콘텐츠 | 2026-12-02 |
| 20261210000000 | 말하기 연습(문장·세션·결과, XP 기록 확장) | M4 | 2026-12-02 |
| 20261211000000 | 문장 시드 1차 (240개) | M4 | 2026-12-02 |
| 20261212000000 | 친구 삭제·인원 상한 30 | M5-A | 2026-12-02 |
| 20261213000000 | R-25 단어 테이블 직접 조회 차단 | M5-A | 2026-12-02 |
| 20261214000000 | 단어 시드 4차 (누적 618) | M5-A | 2026-12-02 |
| 20261215000000 | 문장 시드 2차 (누적 250) | M5-A | 2026-12-02 |
| 20261216000000 | 닉네임 변경·아바타, 닉네임 규칙 단일 출처 | M5-B | 2026-12-03 |
| 20261217000000 | 문장 만들기(단어 순서 맞추기) | M6-A | 2026-12-03 |
| 20261218000000 | 전체 랭킹 + 랭킹 공개 설정 (`ranking_public` 열, 주간 순위 공용 함수) | M7-A | 2026-12-03 |
| 20261219000000 | 단어 시드 5차 (누적 918) | M8-A | 2026-12-04 |
| 20261220000000 | 문장 시드 3차 (누적 370) | M8-A | 2026-12-04 |
| 20261221000000 | 미사용 함수 `ssong_build_quiz(uuid[])` 삭제 | M8-A | 2026-12-04 |
| 20261222000000 | 문장 퀴즈 2종 + 문장 복습(SRS), XP 기록 확장 | M9-A | 2026-12-04 |
| 20261223000000 | 문장 시드 4차 (누적 600, 레벨당 100) | M9-B-1 | 2026-12-05 |
| 20261224000000 | 홈 "오늘의 학습" 체크리스트 집계 RPC `ssong_get_today_progress()` (읽기 전용, 추가만) | M9-B-2 | 2026-12-05 |
| 20261225000000 | 철자 쓰기 연습(세션·결과 테이블, XP 기록 확장, 출석·잔디 교체) | M10-A | 2026-12-08 |
| 20261226000000 | 업적 배지 28개·대표 배지: 새 테이블 `ssong_user_badges`·`ssong_badge_featured`(RLS, 정책 없음, 권한 회수), 새 함수 7개(클라이언트용 `ssong_sync_badges`·`ssong_get_my_badges`·`ssong_set_featured_badge(text)`·`ssong_mark_badges_seen` + 내부 `ssong_badge_keys`·`ssong_attendance_days`·`ssong_badge_eval`), 교체 `ssong_streak`(출석일 목록 위임, 결과 불변)·`ssong_weekly_ranking`·`ssong_global_ranking`(`badge_key` 추가만). 적용 후 함수 78 → 85, 테이블 23 → 25 | M10-B | 2026-12-08 |

### 적용 전후 검증 기준값 (2026-12-04 정함)
마이그레이션 적용 전후 비교에 쓰는 값이다. 조회는 모두 `begin transaction read only` 안에서 한다. 계산식이 바뀌면 값도 바뀌므로 **아래 계산식 그대로** 계산한다.

| 기준 | 계산식 (요약) | 현재 값 (2026-12-04, M9-A 적용 전후 동일) |
|---|---|---|
| 기존 618단어 내용 | `ssong_words` 를 `created_at, content_key` 순으로 처음 618행 → 그 행들을 `content_key` 순으로 `content_key\|word\|meaning_ko\|example\|example_ko` 로 잇고 줄바꿈 문자(SQL `E'\n'`)로 합친 문자열의 md5 | `5ad69fadb0cf39a9ea0cbb6348961bc1` |
| 기존 250문장 내용 | `ssong_sentences` 를 `created_at, content_key` 순으로 처음 250행 → `content_key` 순으로 `content_key\|sentence\|translation` 을 줄바꿈으로 합친 md5 | `019342d413b7e4593222406785da3cdf` |
| 기존 370문장 내용 | `ssong_sentences` 를 `created_at, content_key` 순으로 처음 370행 → `content_key` 순으로 `content_key\|sentence\|translation` 을 줄바꿈으로 합친 md5 | `b716acd2875f1977f315eb633a8abb3a` (`20261223000000` 적용 전후 동일) |
| 전체 600문장 내용 | 위와 같은 계산식, 처음 600행 | `ef0223fd4caa56660d7038c50e46017d` (2026-12-05 적용 후) |
| 기존 370문장 id 목록 | 위 370행을 `content_key` 순으로 `id` 를 `,` 로 합친 md5 (문장 id 가 바뀌지 않았는지) | `60594dd3268e11dbc8ba1dbd80139ca6` (적용 전후 동일) |
| 토이 테이블 | `public` 의 `ssong_` 아닌 relkind r·v·m·p(**시퀀스 제외**): `relname \|\| relkind::text \|\| relrowsecurity::text`(**세 값 사이에 구분자를 넣지 않는다**)를 relname 순으로 `,` 로 합친 md5 (개수:md5) | `8:e8a412469c4080894277e4470758aa5e` (테이블 7 + 뷰 1) |
| 토이 컬럼 | `information_schema.columns` 의 `public`·`ssong_` 아닌 테이블: `table.column:data_type:is_nullable:column_default` 를 (table, column) 순으로 `,` 로 합친 md5 | `40:24730e0fcc8faf0c005b91db217bbd25` |
| 토이 정책 | `pg_policies` 의 `public`·`ssong_` 아닌 테이블: `table.policy:cmd:qual:with_check` 를 (table, policy) 순으로 `,` 로 합친 md5 | `22:25f6a315e00b74d8e87cbd38abf1f207` |
| 토이 함수 | `public` 의 `ssong_` 아닌 함수: `regprocedure:md5(prosrc)` 를 서명 순으로 `,` 로 합친 md5 | `3:e490566e00e03375ed137ed3f9fb9e86` |
- 이전 보고의 옛 값(618단어 `15e21ade…`, 250문장 `49498a4d…`, 토이 테이블 10 = 시퀀스 2 포함)은 계산식이 남아 있지 않아 재현할 수 없으므로 **폐기**한다. 이후 비교는 위 값만 쓴다.
- 위 기준값과 아래 함께 보는 값을 한 번에 읽는 도구가 `npm run db:snapshot` 이다(읽기 전용, `scripts/db-snapshot.mjs`. 사용법은 `CLAUDE.md` 9절). 기준값이 스크립트 안의 `BASELINE` 에 들어 있어 표에 "=" / "다름" 으로 표시된다.
- **스크립트 계산식 재현 확인(2026-12-05, 실제 DB 첫 실행)**: 위 표의 9개 기준값(콘텐츠 md5 5개 + 토이 4범주)이 **모두 "=" 로 일치**했다. 값이 비어 있을 수 있는 열(`column_default`·`qual`·`with_check`)은 `concat()` 으로 이어 붙여 NULL 을 빈 문자열로 둔다 — 이 방식이 기존 기준값을 그대로 재현하므로 기준값을 바꾸지 않았다.
- `ssong_` 함수 서명 목록 md5(참고값, 같은 스크립트 기준): `20261223000000` 적용 상태 `ca8ff891e4580974594ab4e53c6a9bb7`(66개) → `20261224000000` 적용 후 `f3edb0b7e5ec1571cbbd40b4716254c4`(67개) → `20261225000000` 적용 후 `a1d3387296be1e4b094de95fac975902`(78개, 새 11개를 빼면 `f3edb0b7…` 로 같다). 새 서명 하나를 뺀 목록의 md5 가 적용 전 값과 같아 **추가 1개·삭제 0개·기존 서명 불변**이 확인됐다. `20261226000000` 적용 후는 `a988cb3ec84133709e5112e86ba36d5e`(85개)이고, **새 7개를 뺀 78개의 md5 가 `a1d3387296be1e4b094de95fac975902`** 로 적용 전과 같아 추가 7개·삭제 0개·기존 서명 불변이 확인됐다.
- **객체 수 기준(2026-12-08, `20261226000000` 적용 후)**: `ssong_` 테이블 25개(모두 RLS 켜짐), `ssong_` 함수 85개(authenticated 실행 가능 33개, anon 실행 가능 0개), 마이그레이션 이력 27건(마지막 `20261226000000`). 토이 객체 4범주 md5와 콘텐츠 md5 5개는 위 표의 값에서 바뀌지 않았다.
- 그 밖에 함께 보는 값: 이력 건수, `ssong_` 함수 수·서명 목록 md5·authenticated/anon 실행 가능 수, `ssong_` 테이블 수와 RLS, 프로필·친구·XP 행 수와 합계·kind별 개수, 단어·트랙·문장·트랙 수, 사용자별 `ssong_get_dashboard` 응답(JWT 클레임만 설정, 쓰기 없음).

### XP·상한·출석 요약
| 활동 | XP (값의 출처) | 하루 상한 (KST) | 출석 |
|---|---|---|---|
| 단어 학습·복습 세트 | 정답당 10 + 세트 제출 보너스 20 (`ssong_xp_for`) | 없음 | 세트 제출(보너스 기록) |
| 말하기 연습 | 음성 통과 15, 자기 평가 통과 5, 세트 보너스 20 (`ssong_speaking_rules`) | 300, 보너스 먼저 지급 | 세트 제출 (XP 0 이어도) |
| 문장 만들기 | 정답당 10 + 모든 문항 응답 시 보너스 20 (`ssong_build_rules`) | 300 (말하기와 별도), 보너스 먼저 지급 | 모든 문항에 답하고 마감 (XP 0 이어도) |
| 문장 퀴즈·문장 복습 (M9-A) | 정답당 10 + 모든 문항 응답 시 보너스 20 (`ssong_squiz_rules`) | 300 (둘 합산, 말하기·문장 만들기와 별도), 보너스 먼저 지급 | 모든 문항에 답하고 마감 (XP 0 이어도) |
| 철자 쓰기 (M10-A) | 정답당 10 + 모든 문항 응답 시 보너스 20 (`ssong_spell_rules`) | 300 (다른 활동과 별도), 보너스 먼저 지급 | 모든 문항에 답하고 마감 (XP 0 이어도) |
- 오늘 XP·주간 XP·주간 랭킹은 `ssong_xp_events` 의 모든 기록을 더한다. 상한에 걸려 0 이 된 지급분은 기록 행을 만들지 않는다.
- 잔디 칸 숫자 = 그날 학습·복습한 서로 다른 단어 수 + 말하기로 연습한 문장 수 + 문장 만들기로 답한 문장 수 + 문장 퀴즈로 답한 문장 수 + 철자 쓰기로 답한 서로 다른 단어 수(M10-A).

## 데이터 모델
### 적용 대상 (M1-A, `supabase/migrations/20261201000000_ssong_auth_invite.sql` 적용됨, `20261201010000_ssong_register.sql` 적용됨, `20261202000000_ssong_user_settings.sql` 적용됨, `20261203000000_ssong_learning.sql` 적용됨)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_profiles` | `user_id`(PK, auth.users 참조, on delete cascade), `nickname`(형식 check, `lower(nickname)` 유니크 인덱스), `created_at` | RLS: authenticated 본인 행 SELECT만. INSERT/UPDATE/DELETE 정책·권한 없음 |
| `ssong_register(p_nickname)` | 자유 가입(D-037). SECURITY DEFINER, `search_path=''`. 결과 텍스트 코드: `ok`/`not_authenticated`/`already_registered`/`invalid_nickname`/`nickname_taken`. 동시 가입 unique_violation 처리 | EXECUTE는 authenticated만 |
| `ssong_user_settings` (M1-B-0, 적용됨 2026-12-01) | `user_id`(PK, auth.users 참조, on delete cascade), `lang`(기본 'en'), `purpose`, `level`(smallint, 0~5 check), `updated_at`. `20261202000000_ssong_user_settings.sql` | RLS: authenticated 본인 행 SELECT만. INSERT/UPDATE/DELETE 정책·권한 없음 |
| `ssong_save_settings(p_lang, p_purpose, p_level)` (M1-B-0, 적용됨 2026-12-01) | SECURITY DEFINER, `search_path=''`. 값 검증(lang en/ja/ko, purpose 5종, level 0~5) 후 upsert. 가입(프로필) 없는 사용자 거부. 결과 코드: `ok`/`not_authenticated`/`not_registered`/`invalid_lang`/`invalid_purpose`/`invalid_level` | EXECUTE는 authenticated만 |
| `ssong_words` (M1-B-1, 적용됨 2026-12-01) | `id`(uuid), `content_key`(unique), `lang`, `level`(0~5), `word`, `meaning_ko`, `example`, `example_ko`, `created_at`. `20261203000000_ssong_learning.sql` | RLS 켜고 정책·권한 없음(RPC 응답으로만 본다. M5-A `20261213000000` 에서 회수, R-25) |
| `ssong_word_tracks` (M1-B-1, 적용됨 2026-12-01) | `word_id`, `track`(daily/travel/business/exam), PK(word_id, track) | RLS 켜고 정책·권한 없음(M5-A `20261213000000` 에서 회수, R-25. 그 전에는 authenticated SELECT) |
| `ssong_study_sessions` (M1-B-1, 적용됨 2026-12-01) | 서버가 고른 세션 단어 `word_ids uuid[]`, 선정 당시 lang/level/purpose, `filled_from_daily`, `created_at`, `submitted_at` | RLS 켜고 정책 없음 + 권한 회수 → 클라이언트 접근 불가(RPC 전용) |
| `ssong_study_logs` (M1-B-1, 적용됨 2026-12-01) | `id`, `user_id`, `word_id`, `session_id`, `quiz_type`('meaning_choice'), `is_correct`, `answered_at` | RLS: 본인 행 SELECT만. 쓰기는 RPC로만 |
| `ssong_start_session(p_count)` (적용됨) | SECURITY DEFINER. 가입·설정 확인 → 이어하기 또는 신규 선정(트랙 → daily 채움) → 0개면 no_content(그 lang·level 단어 없음)/exhausted(모두 학습) → 세션 저장 → jsonb(status, session_id, resumed, filled_from_daily, words, distractors) | EXECUTE는 authenticated만 |
| `ssong_submit_answers(p_session_id, p_answers)` (적용됨) | SECURITY DEFINER. 본인 세션·미제출·세션 단어와 정확히 같은 집합(각 1회)일 때만 로그 저장. 행 잠금으로 동시 제출 방지 | EXECUTE는 authenticated만 |
| `ssong_session_payload(uuid, boolean)` (내부, 적용됨) | 세션 응답 jsonb 생성 | anon·authenticated·PUBLIC EXECUTE 회수(내부 호출 전용) |
| `ssong_invite_codes` (휴면) | `code`(PK, 대문자·숫자만), `note`, `created_at`, `used_by`, `used_at`. 초대제 복귀용으로 보존, 현재 사용 안 함 | RLS 켜고 정책 없음 + anon/authenticated 권한 회수 → 클라이언트 접근 불가 |
| `ssong_redeem_invite(p_code, p_nickname)` (휴면) | SECURITY DEFINER, `search_path=''`. 결과 텍스트 코드: `ok`/`not_authenticated`/`already_registered`/`invalid_nickname`/`nickname_taken`/`invalid_code`/`code_used` | EXECUTE는 authenticated만 |
- (휴면 함수) 코드 사용 처리는 `UPDATE … WHERE used_by IS NULL RETURNING` 한 문장으로 원자적. 프로필 INSERT가 중복으로 실패하면 같은 블록이라 코드 사용도 함께 되돌린다.
- 규칙(닉네임 2~12자, 휴면 코드 정규화)은 `src/lib/auth/signup.ts`에도 같은 내용이 있다(화면 안내용). 최종 판단은 DB.
- 초대 코드 발급: `docs/07-invite-codes.md` (휴면).

### 적용됨 (M2-A, 2026-12-02, `supabase/migrations/20261205000000_ssong_review.sql`)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_user_words` | PK(user_id, word_id), `box`(0~5), `due_at`, `correct_count`, `wrong_count`, `last_answered_at`. 인덱스 (user_id, due_at) | RLS: 본인 행 SELECT만. 쓰기는 RPC로만 |
| `ssong_study_sessions` 열 추가 | `kind`('new'/'review', 기본 'new'), `quiz` jsonb(보기·정답, 기존 세션은 null) | 기존과 같음(클라이언트 접근 불가) |
| `ssong_study_logs` 열 추가 | `choice` smallint(고른 보기 번호, 기존 기록은 null) | 기존과 같음 |
| `ssong_srs_next(box, is_correct, now)` | 간격 계산(교체 단위). 다음 상자·due_at | 내부 전용(EXECUTE 회수) |
| `ssong_build_quiz(word_ids)` | 문제 만들기(오답 보기는 레벨 가까운 순·무작위, 같은 뜻 제외). M2-B 에서 대체되어 **2026-12-04 삭제됨**(20261221000000, D-067) | 내부 전용 |
| `ssong_session_payload` (교체) | 응답에 `kind`, `questions` 추가, `distractors` 제거, 복습 세션은 `words` 빈 배열 | 내부 전용 |
| `ssong_session_result(session_id, status)` | 제출 결과(문제별 판정·정답·상자·due) | 내부 전용 |
| `ssong_start_session` (교체) | 이어하기를 kind='new'·quiz 있는 세션으로 한정, 새 세션에 quiz 저장 | authenticated만 |
| `ssong_start_review(p_count)` | 복습 세트 시작/이어하기. status: ok/empty/no_settings/… | authenticated만 |
| `ssong_submit_answers` (교체) | 답안 `{word_id, choice}`, 서버 판정·기록·복습 상태 갱신. status: ok/already_submitted/not_found/expired/invalid_answers/not_authenticated | authenticated만 |
| `ssong_get_dashboard()` | 홈 집계(읽기 전용) | authenticated만 |
- 적용 시 기존 `ssong_study_logs`를 시간 순서대로 `ssong_srs_next`에 넣어 `ssong_user_words`를 채운다(기록은 그대로).

### 적용됨 (M3-A, 2026-12-02, `supabase/migrations/20261206000000_ssong_gamification.sql`)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_xp_events` | `id`, `user_id`, `session_id`, `kind`('correct'/'set_bonus'), `xp`(>0), `created_at`. unique(session_id, kind), 인덱스 (user_id, created_at) | RLS: 본인 행 SELECT만. 쓰기는 RPC로만 |
| `ssong_friend_codes` | `user_id`(PK), `code`(unique, 8자 형식 check), `created_at` | RLS: 본인 행 SELECT만 |
| `ssong_friendships` | PK(user_id, friend_id), 자기 자신 불가 check, 양방향 두 행 | RLS: 본인(user_id) 행 SELECT만 |
| `ssong_friend_code_failures` | `user_id`(PK), `window_started_at`, `failures` (1시간 고정 구간 실패 수) | RLS 켜고 정책·권한 없음(RPC 전용) |
| `ssong_xp_for`, `ssong_week_start` | XP 값·주 시작(순수 계산) | 내부 전용 |
| `ssong_streak`, `ssong_weekly_ranking`, `ssong_ensure_friend_code` | 연속 출석·랭킹 집계·코드 생성 | 내부 전용 |
| `ssong_session_result`·`ssong_submit_answers`·`ssong_get_dashboard` (교체) | XP 필드 추가(기존 필드 유지) | 기존과 같음 |
| `ssong_get_friend_code()`, `ssong_add_friend(text)`, `ssong_get_weekly_ranking()` | 친구 코드·친구 추가·주간 랭킹 | authenticated만 |
- 적용 시 제출된 세션마다 학습 기록의 정답 수로 XP 를 채운다(INSERT 만, 멱등).

### 적용됨 (M2-B, 2026-12-02, `supabase/migrations/20261208000000_ssong_quiz_types.sql`)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_study_logs` 제약 교체 | `quiz_type` 허용 값: 'meaning_choice', 'word_choice', 'sentence_blank' | 기존과 같음 |
| `ssong_pick_quiz_type(kind, box, blank_ok, r)` | 유형 선택(교체 단위, 비율 상수) | 내부 전용 |
| `ssong_blank_example(example, word)` | 빈칸 예문 또는 null | 내부 전용 |
| `ssong_build_question(word_id, type)` | 유형별 문제 하나(보기·정답·빈칸 예문) | 내부 전용 |
| `ssong_build_typed_quiz(user_id, word_ids, kind)` | 세트 문제(유형 선택 + 순서 섞기). 기존 `ssong_build_quiz` 는 이 뒤로 호출처가 없어 삭제했다(D-067) | 내부 전용 |
| `ssong_session_payload`·`ssong_start_session`·`ssong_start_review`·`ssong_submit_answers` (교체) | 문제에 type·유형별 필드, 기록에 실제 유형. 판정·XP·SRS 규칙은 그대로 | 기존과 같음 |

### 적용됨 (M4, 2026-12-02, `supabase/migrations/20261210000000_ssong_speaking.sql`, 시드 `20261211000000_ssong_sentences_seed.sql`)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_sentences` | `id`, `content_key`(unique), `lang`, `level`(0~5), `sentence`, `translation`, `created_at` | RLS 켜고 정책·권한 없음(RPC 응답으로만 본다) |
| `ssong_sentence_tracks` | PK(sentence_id, track), track(daily/travel/business/exam) | RLS 켜고 정책·권한 없음 |
| `ssong_speaking_sessions` | `user_id`, `lang`, `level`, `purpose`, `track`(vocab 은 null), `filled_from_daily`, `items` jsonb(정답 문장 포함), `status`(started/submitted), `mode`(stt/self/mixed), `created_at`, `submitted_at` | RLS 켜고 정책·권한 없음(RPC 전용) |
| `ssong_speaking_results` | PK(session_id, sentence_id), `user_id`, `ord`, `mode`(stt/self), `score`(0~100, 자기 평가 null), `passed`, `attempts`(0~99), `created_at`. transcript 열 없음 | RLS: 본인 행 SELECT만. 쓰기는 RPC로만 |
| `ssong_xp_events` 변경 | `session_id` null 허용, `speaking_session_id` 추가(말하기 세션 FK), 둘 중 정확히 하나, kind 에 'speaking'·'speaking_bonus' 추가, unique(speaking_session_id, kind) | 기존과 같음 |
| `ssong_speaking_rules`, `ssong_speaking_words`, `ssong_speaking_score`, `ssong_speaking_award` | 규칙 값, 정규화, 채점, 상한 적용(순수 계산, 교체 단위) | 내부 전용 |
| `ssong_speaking_xp_today`, `ssong_speaking_payload`, `ssong_speaking_result` | 오늘 말하기 XP, 시작·결과 응답 | 내부 전용 |
| `ssong_start_speaking()`, `ssong_submit_speaking(uuid, jsonb)` | 말하기 시작·제출 | authenticated만 |
| `ssong_streak`·`ssong_get_dashboard` (교체) | 출석에 말하기 제출 포함, 잔디에 문장 수 포함(인자·응답 모양 동일) | 기존과 같음 |

### 적용됨 (M5-A, 2026-12-02, `supabase/migrations/20261212000000_ssong_friends_manage.sql`, `20261213000000_ssong_words_lockdown.sql`, 시드 `20261214000000_ssong_words_seed_4.sql`·`20261215000000_ssong_sentences_seed_2.sql`)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_friend_limit()` | 친구 인원 상한 30 (교체 단위, 값은 이 함수 한 곳) | 내부 전용 |
| `ssong_remove_friend(text)` | 닉네임으로 내 친구를 찾아 양쪽 행 2개를 함께 삭제. 내 관계가 아니면 not_found. 알림 없음, 코드는 남아 재추가 가능 | authenticated만 |
| `ssong_add_friend(text)` (교체) | 코드 확인 → self → already_friends 다음에 인원 상한 검사. 요청자·상대 중 한쪽이라도 30명이면 friend_limit(+limit, whose). 올바른 코드이므로 실패 횟수에는 넣지 않는다 | 기존과 같음 |
| `ssong_weekly_ranking` (교체) | 응답에 `friend_limit` 추가(집계·정렬은 그대로) | 내부 전용 |
| `ssong_words`·`ssong_word_tracks` 권한 회수 | 조회 정책(`using (true)`)과 anon/authenticated SELECT 권한을 함께 회수. RLS 는 켜 둔 채 정책 0개 → 단어를 읽는 길은 SECURITY DEFINER 함수뿐 (R-25) | 접근 불가 |

### 적용됨 (M5-B, 2026-12-03, `supabase/migrations/20261216000000_ssong_profile_identity.sql`)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_profiles` 열 2개 추가 | `nickname_changed_at`(timestamptz, null 허용 — null = 아직 안 바꿈 → 첫 변경 즉시 가능), `avatar_key`(text not null default 'a01', CHECK = `ssong_avatar_keys()`) | 기존과 같음(RLS 본인 행 SELECT, 쓰기는 RPC) |
| `ssong_nickname_normalize`, `ssong_nickname_valid`, `ssong_nickname_cooldown` | 닉네임 규칙(공백 제거 / 2~12자·한글·영문·숫자·밑줄 / 7일)의 **단일 출처**. 가입과 변경이 같은 함수를 쓴다 | 내부 전용 |
| `ssong_avatar_keys()` | 아바타 허용 목록 a01~a12 (교체 단위). 열 CHECK 제약도 이 함수를 쓴다 | 내부 전용 |
| `ssong_change_nickname(text)` | 닉네임 변경. 검사 순서 = 로그인 → 가입 → 형식 → same_nickname → cooldown → nickname_taken → 저장. 본인 행 잠금으로 동시 변경 차단. 대소문자만 바꾸는 것은 변경으로 본다 | authenticated만 |
| `ssong_set_avatar(text)` | 허용 목록 안의 key 만 본인 행에 저장 | authenticated만 |
| `ssong_register(text)` (교체) | 닉네임 규칙을 새 규칙 함수로 위임(정규식 복제 제거). 결과 코드·동작은 그대로 | 기존과 같음 |
| `ssong_weekly_ranking` (교체) | entries 각 항목에 `avatar_key` 추가. 집계·정렬·기존 필드·노출 범위는 그대로 | 내부 전용 |
- 기존 데이터 변경은 `avatar_key` 기본값 채우기뿐이다(마이그레이션에 UPDATE / DELETE 문이 없다).
- 휴면 함수 `ssong_redeem_invite`(초대제 복귀용)는 손대지 않았다 → 닉네임 정규식 사본이 그 함수에 남아 있다(R-28).
- 친구 행 DELETE 는 마이그레이션이 아니라 `ssong_remove_friend` 함수 안에서만 일어난다(마이그레이션 자체는 데이터를 넣거나 지우지 않는다).
- 동시 추가로 상한을 넘지 않게 두 사람의 `ssong_profiles` 행을 `user_id` 순서로 잠근다(잠금 순서가 같아 교착 없음).
- 시드: 단어 618개(트랙 연결 1076), 문장 250개(트랙 연결 444). 기존 방식(content_key upsert, 트랙은 추가만).

### 적용됨 (M6-A, 2026-12-03, `supabase/migrations/20261217000000_ssong_sentence_build.sql`)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_build_sessions` | `user_id`, `lang`, `level`, `purpose`, `track`, `filled_from_daily`, `items` jsonb(정답 문장·조각·섞은 순서), `status`(started/submitted), `completed`, `created_at`, `submitted_at` | RLS 켜고 정책 없음, 권한 전부 회수(RPC 전용) |
| `ssong_build_results` | PK(session_id, ord), `sentence_id`, `user_id`, `answered`, `correct`, `answered_at`, `created_at`. 사용자가 고른 순서는 저장 안 함 | RLS: 본인 행 SELECT만. 쓰기는 RPC로만 |
| `ssong_xp_events` 변경 | `build_session_id` 추가(FK), 세션 id 세 가지 중 정확히 하나, kind 에 'build'·'build_bonus' 추가, unique(build_session_id, kind) | 기존과 같음 |
| `ssong_build_rules`, `ssong_build_tokens`, `ssong_build_shuffle` | 규칙 값, 조각 나누기, 섞기(교체 단위) | 내부 전용 |
| `ssong_build_xp_today`, `ssong_build_payload`, `ssong_build_answer_result`, `ssong_build_result` | 오늘 문장 만들기 XP, 시작·답변·마감 응답 | 내부 전용 |
| `ssong_start_build()`, `ssong_answer_build(uuid, int, int[])`, `ssong_finish_build(uuid)` | 시작·답변·마감 | authenticated만 |
| `ssong_streak`·`ssong_get_dashboard` (교체) | 출석에 문장 만들기 세트 완료 포함, 잔디에 문장 만들기 문장 수 포함(인자·응답 모양 동일) | 기존과 같음 |

### 적용됨 (M7-A, 2026-12-03, `supabase/migrations/20261218000000_ssong_global_ranking.sql`)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_profiles.ranking_public` 열 추가 | boolean not null default **true**. 전체 랭킹에 내 닉네임·아바타를 보일지. 기존 행은 모두 true 로 채워진다 | 기존과 같음(RLS 본인 행 SELECT, 쓰기는 RPC) |
| `ssong_global_ranking_size()` | 전체 랭킹 목록 길이 50 (교체 단위) | 내부 전용 |
| `ssong_weekly_rank_rows(uuid[], timestamptz)` | **주간 합산·정렬의 단일 출처**. 주어진 사용자 집합의 이번 주 XP 합·마지막 XP 시각·순위를 돌려준다. 프로필이 없는 사용자는 빠지고, XP 0 도 행으로 돌려준다(걸러내는 것은 부르는 쪽) | 내부 전용 |
| `ssong_global_ranking(uuid, timestamptz)` | 공개 사용자 중 XP > 0 인 사람의 상위 50명 + 내 순위. 내 순위는 "공개 사용자 + 나" 집합에서 계산하므로 내가 비공개여도 값이 나오고, 다른 비공개 사용자는 어느 계산에도 들어가지 않는다 | 내부 전용 |
| `ssong_get_global_ranking()` | 전체 랭킹 RPC | authenticated만 |
| `ssong_get_ranking_public()`, `ssong_set_ranking_public(boolean)` | 내 공개 여부 읽기·쓰기(본인 행만). 값이 null 이면 invalid_value | authenticated만 |
| `ssong_weekly_ranking` (교체) | 주간 합산·정렬을 `ssong_weekly_rank_rows` 에 위임. 응답 필드·값·정렬·`friend_count`·`friend_limit` 은 그대로(기존 DB 테스트로 증명) | 내부 전용 |
- 기존 데이터 변경은 `ranking_public` 기본값 채우기뿐이다(마이그레이션에 UPDATE / DELETE 문이 없다). 공개 여부 변경은 RPC 안에서 본인 행에만 일어난다(D-060 과 같은 해석).
- 적용 후 읽기 확인(2026-12-03): 기존 프로필 2명 모두 `ranking_public = true`, 닉네임·행 수 불변. `ssong_` 함수 50 → 56, authenticated 실행 18 → 21, anon 실행 0 유지. `ssong_weekly_ranking`·`ssong_get_weekly_ranking` 권한 불변. XP 12행·610XP, 친구 0, 단어 618, 문장 250 불변. 토이 객체 md5 불변. 두 사용자로 실제 호출해 응답에 `user_id` 가 없음을 확인.
- 새 테이블은 없다. 앱 전체가 쓰는 프로필 조회에는 `ranking_public` 을 넣지 않는다(D-064) → 화면을 먼저 배포해도 앱이 깨지지 않는다.
- 전체 랭킹 응답에도 `user_id` 는 넣지 않는다(DB 테스트가 응답 키·값 전체를 훑어 확인한다).

### 적용됨 (M8-A 콘텐츠 2차 확대 + 미사용 함수 정리, 2026-12-04)
| 파일 | 내용 | 접근 |
|---|---|---|
| `20261219000000_ssong_words_seed_5.sql` | 단어 918개(누적) upsert, 트랙 연결 1510개 insert-only. 기존 시드와 같은 방식(`content_key` 기준 upsert, 트랙은 추가만, 삭제 없음) | 기존과 같음 |
| `20261220000000_ssong_sentences_seed_3.sql` | 문장 370개(누적) upsert, 트랙 연결 629개 insert-only. 방식 동일 | 기존과 같음 |
| `20261221000000_ssong_drop_unused_quiz.sql` | `drop function public.ssong_build_quiz(uuid[]);` 한 줄. `IF EXISTS`·`CASCADE` 없음 | 삭제 후 존재하지 않음 |
- 시드 두 파일은 `npm run seed:words` / `npm run seed:sentences` 로 콘텐츠 JSON 에서 생성한다(같은 입력이면 바이트 단위로 같은 결과).
- 새 객체·새 열·새 함수는 없다. 기존 단어·문장의 id 와 학습 기록은 그대로 두고, 같은 `content_key` 는 내용만 갱신한다.
- 삭제 대상 함수의 참조는 모두 정리했다: `supabase/tests/quizTypes.db.test.ts` 는 `ssong_build_typed_quiz` 로 만든 문제에서 `type`·`sentence` 키를 떼어 "이전 형식" 세션을 만들고, 권한·속성 점검 목록(friends·review·sentenceBuild)에서는 이 함수를 뺐다. 삭제 뒤 함수가 남아 있지 않음을 DB 테스트가 확인한다.
- 적용 후 읽기 확인(2026-12-04): 단어 618 → **918**(트랙 연결 1076 → **1510**), 문장 250 → **370**(트랙 연결 444 → **629**), 빈칸 가능 단어 579 → **879**. `ssong_` 함수 56 → **55**(빠진 것은 `ssong_build_quiz(uuid[])` 하나뿐, 추가 0), authenticated 실행 21·anon 0 불변. 기존 618단어·250문장의 내용 md5 불변(`15e21ade…`, `49498a4d…`), 프로필 3·친구 0·XP 16행 850XP 불변. 토이 객체 md5 4범주(테이블 10·컬럼 40·정책 22·함수 3) 모두 불변. 이력 22건. 조회는 `begin transaction read only` 안에서 하고 쓰기 시도가 25006 으로 거부되는 것까지 확인.

### 적용됨 (M9-A, 2026-12-04, `supabase/migrations/20261222000000_ssong_sentence_quiz.sql`)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_squiz_sessions` | `user_id`, `kind`(quiz/review), `lang`, `level`, `purpose`, `track`, `filled_from_daily`, `items` jsonb(문항·보기·정답 번호·원문·번역), `status`(started/submitted), `completed`, `created_at`, `submitted_at` | RLS 켜고 정책·권한 없음(RPC 전용) |
| `ssong_squiz_results` | PK(session_id, ord), `sentence_id`, `user_id`, `quiz_type`(meaning/blank), `answered`, `correct`, `choice`, `answered_at` | RLS 켜고 정책·권한 없음(RPC 전용) |
| `ssong_user_sentences` | PK(user_id, sentence_id), `box`(0~5), `due_at`, `correct_count`, `wrong_count`, `last_answered_at` (단어 `ssong_user_words` 와 같은 모양) | RLS 켜고 정책·권한 없음(RPC 전용) |
| `ssong_xp_events` 변경 | `squiz_session_id` 추가(FK), 세션 id 네 가지 중 정확히 하나, kind 에 'squiz'·'squiz_bonus' 추가(문장 퀴즈 세션에만), unique(squiz_session_id, kind) | 기존과 같음 |
| `ssong_squiz_rules`, `ssong_squiz_blank`, `ssong_squiz_items` | 규칙 값(10/20/300/10), 빈칸 문항, 세트 문항 만들기 | 내부 전용 |
| `ssong_squiz_xp_today`, `ssong_squiz_payload`, `ssong_squiz_answer_result`, `ssong_squiz_result` | 오늘 문장 퀴즈 XP(복습 포함), 시작·답변·마감 응답 | 내부 전용 |
| `ssong_start_sentence_quiz()`, `ssong_start_sentence_review()`, `ssong_answer_sentence_quiz(uuid, int, int)`, `ssong_finish_sentence_quiz(uuid)` | 시작 2종·답변·마감 (SECURITY DEFINER, search_path = '') | authenticated만 |
| `ssong_streak`·`ssong_get_dashboard` (교체) | 출석에 문장 퀴즈 완료 마감 포함, 잔디에 문장 퀴즈 문장 수 포함, `review_due_sentences` 추가(기존 필드 그대로) | 기존과 같음 |
- 새 응답에는 `user_id` 를 넣지 않는다. 앱 전체가 쓰는 프로필 조회는 건드리지 않는다(D-064).
- 데이터 INSERT/UPDATE/DELETE 문은 없다. 기존 콘텐츠·기존 마이그레이션은 바꾸지 않는다.
- 적용 후 읽기 확인(2026-12-04): 드라이런 대상 1건만 확인 후 `db push`. 이력 22 → **23**(마지막 20261222000000), `ssong_` 함수 55 → **66**(추가 11개뿐·삭제 0, 전부 `search_path = ''`), authenticated 실행 21 → **25**(새 RPC 4개)·anon 0, 새 내부 함수 7개 실행 권한 없음, 새 RPC 4개 SECURITY DEFINER. 테이블 18 → **21** 전부 RLS, 새 테이블 3개 정책 0·anon/authenticated 권한 없음·행 0. `ssong_xp_events` 16행·850XP·kind별(correct 8, set_bonus 8) 불변, `squiz_session_id` 열과 새 제약 2개(`squiz_kind_check`, `squiz_session_kind_key`)·교체 제약 2개 존재. 프로필 3·친구 0·단어 918·word_tracks 1510·문장 370·sentence_tracks 629, 먼저 들어간 618단어·250문장 내용 md5 불변. 토이 객체 md5 4범주(테이블·컬럼·정책·함수) 불변. 사용자 3명의 `ssong_get_dashboard` 응답을 적용 전후로 비교해 차이는 `review_due_sentences`(모두 0) 추가뿐(연속 출석·오늘 출석 그대로). 조회는 `begin transaction read only` 안에서 하고 쓰기 시도가 25006 으로 거부되는 것까지 확인.

### 적용됨 (M9-B-1 문장 콘텐츠 3차 확대, 2026-12-05, `supabase/migrations/20261223000000_ssong_sentences_seed_4.sql`)
| 파일 | 내용 | 접근 |
|---|---|---|
| `20261223000000_ssong_sentences_seed_4.sql` | 문장 600개(누적) upsert, 트랙 연결 916개 insert-only. 기존 시드와 같은 방식(`content_key` 기준 upsert, 트랙은 추가만, 삭제 없음) | 기존과 같음 |
- `npm run seed:sentences` 로 콘텐츠 JSON 에서 생성한다(두 번 생성해 바이트 단위로 같은 결과임을 확인했다). 줄 수 1535, SHA-256(LF 기준) `92f683313077623d2042165fa37d3707456e284dd17aba4e5b7fcc35833f7503`(적용 직전 재계산해 일치 확인).
- 새 객체·새 열·새 함수는 없고, `ssong_sentences`·`ssong_sentence_tracks` 에 대한 INSERT(…on conflict) 만 들어 있다. DELETE/UPDATE/DROP/ALTER 문은 없다.
- 기존 370개 문장 행은 `20261220000000_ssong_sentences_seed_3.sql` 과 **한 글자도 다르지 않다**(생성 결과를 키 단위로 비교해 확인) → 그 370개에 대한 upsert 는 값이 같아 아무것도 바꾸지 않고, 신규 230개만 새로 들어간다. 기존 트랙 연결 629개도 그대로 있고(제거 없음) 290개가 더해진다.
- 기존 문장의 id·학습 기록·복습 일정(`ssong_user_sentences`)은 그대로 유지된다.
- R-22: 새 열·새 함수를 쓰는 화면이 없고 RPC 응답 모양도 그대로이므로 **배포 순서 제약이 없었다**.
- 적용 후 읽기 확인(2026-12-05): 드라이런 대상 1건만 확인 후 `db push --yes`. 이력 23 → **24**(마지막 20261223000000). 문장 370 → **600**(레벨별 각 100), `sentence_tracks` 629 → **916**(daily 600·travel 132·business 89·exam 95). 신규 230개 `content_key` 전부 존재(빠진 키 0), 세 자리 키 6개(레벨마다 `-100` 하나). 빈칸 가능 문장 **593/600**(98.8%, Lv0 98·Lv1 99·Lv2 98·Lv3 99·Lv4 99·Lv5 100 — `ssong_squiz_blank(id) is not null` 로 DB 에서 직접 측정, 신규 230개는 **230/230**). 불변 확인: 단어 918·word_tracks 1510, `ssong_` 함수 66(authenticated 25·anon 0), 테이블 21 전부 RLS, 기존 370문장 내용 md5 `b716acd2…`·id 목록 md5 `60594dd3…`·처음 250문장 md5 `019342d4…`·처음 618단어 md5 `5ad69fad…`, 토이 객체 md5 4범주(테이블 8·컬럼 40·정책 22·함수 3) 모두 불변. 프로필 3·친구 0·XP 16행 850XP(kind별 correct 8·set_bonus 8)·문장 퀴즈 세션 0·결과 0·`ssong_user_sentences` 0 모두 적용 직전 값과 같다(사용자 활동 없음). 조회는 `begin transaction read only` 안에서 하고 임시 테이블 생성 시도가 `25006` 으로 거부되는 것까지 확인.

### 적용됨 (M9-B-2 홈 "오늘의 학습" 체크리스트, 2026-12-05, `supabase/migrations/20261224000000_ssong_today_progress.sql`)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_get_today_progress()` | 홈 체크리스트 집계. SECURITY DEFINER, `stable`, `search_path=''`. 읽기만 하고 쓰기 문장이 없다. 응답 jsonb: `status`(ok/not_authenticated/not_registered) · `today`(KST 날짜) · `done` · `total`(4) · `all_done` · `review_due`(단어 + 문장 합산) · `items`[{`key`, `done`}] 4개(`review`, `new_words`, `sentence_quiz`, `speak_build` 순). **user_id 를 내보내지 않는다** | EXECUTE 는 authenticated 만(anon·PUBLIC 회수) |
- 새 테이블·새 열이 없고 기존 함수를 교체하지 않는다(추가만). 줄 수 139, SHA-256(LF 기준) `f863549105f6e3ba6a488fe25aad759d85c0c8064bb68cf752d267add7fcc3ab`.
- 완료 판정(모두 서버가 KST 그날 0시 이후로 판정한다. D-075):

| 항목 | 완료 조건 | 보는 곳 |
|---|---|---|
| `review` | 복습 대상(단어 + 문장)이 0개 **이거나** 오늘 복습 세트를 1회 이상 마감 | `ssong_user_words`·`ssong_user_sentences` 의 `due_at` + `ssong_study_sessions`(kind `review`, `submitted_at`) + `ssong_squiz_sessions`(kind `review`, `status='submitted'`) |
| `new_words` | 오늘 새 단어 세트를 1회 이상 마감 | `ssong_study_sessions`(kind `new`, `submitted_at`) |
| `sentence_quiz` | 오늘 문장 퀴즈 세트를 1회 이상 마감 | `ssong_squiz_sessions`(kind `quiz`, `status='submitted'`) |
| `speak_build` | 오늘 말하기 **또는** 문장 만들기를 1회 이상 마감 | `ssong_speaking_sessions`·`ssong_build_sessions`(`status='submitted'`) |

- 문장 퀴즈와 문장 복습은 같은 테이블 `ssong_squiz_sessions` 의 `kind`(`quiz`/`review`)로 구분한다 → 문장 복습은 `review` 항목에만 들어가고 `sentence_quiz` 로 세지 않는다.
- 복습 대상 수는 `ssong_get_dashboard` 의 `review_due`·`review_due_sentences` 와 **같은 계산식**(현재 배우는 언어만)을 쓴다. 틀린 항목이 바로 다시 나오기 때문에 세트를 마친 뒤에도 대상이 남을 수 있어 "오늘 마감" 조건이 함께 필요하다.
- XP·연속 출석 규칙은 건드리지 않는다. 체크리스트는 완료 표시뿐이고 보너스 XP 가 없다.
- R-22: 홈 카드가 이 새 RPC 를 읽으므로 **마이그레이션 먼저 → 화면 배포 나중**(그대로 지켰다). 다만 화면이 먼저 나가도 홈은 깨지지 않는다(RPC 실패·응답 모양 불일치 시 그 카드만 숨고 다른 카드는 그대로).
- 적용 후 읽기 확인(2026-12-05): 적용 직전 줄 수 139·SHA-256(LF) `f8635491…` 재계산해 일치 확인, 드라이런 대상 1건만 확인 후 `db push --yes`. 이력 24 → **25**(마지막 20261224000000), `ssong_` 함수 66 → **67**(authenticated 실행 25 → **26**, anon 0 그대로. 새 서명을 뺀 목록 md5 가 적용 전 값 `ca8ff891…` 과 같아 추가 1개·삭제 0개·기존 서명 불변). 새 함수는 `prosecdef = true`·`proconfig = {search_path=""}`·`provolatile = s`(stable)이고 EXECUTE 는 authenticated 만(anon·PUBLIC false, 실제로 anon 역할 호출이 `42501 permission denied` 로 거부). **불변 확인**: 테이블 21개 전부 RLS·행 수 전부 동일(`ssong_words` 918·`ssong_word_tracks` 1510·`ssong_sentences` 600·`ssong_sentence_tracks` 916·`ssong_study_logs` 76·`ssong_study_sessions` 15·`ssong_user_words` 70·`ssong_xp_events` 16·`ssong_profiles` 3 등), 콘텐츠 md5 5개·토이 4범주 md5(테이블 8·컬럼 40·정책 22·함수 3)·사용자 활동 수치(XP 16행 850XP, kind별 correct 8·690 / set_bonus 8·160) 모두 적용 전과 동일. 사용자 3명에게 JWT 클레임만 설정하고 `authenticated` 역할로 `ssong_get_today_progress()` 를 호출해 응답 구조(키 7개, `total` 4, 항목 4개 순서, user_id 없음)와 `done` 값을 세션·대기 테이블 직접 집계와 교차 확인했다(3명 모두 일치: 사용자 1 = 0/4·대기 60, 사용자 2 = 0/4·대기 10, 사용자 3 = 1/4·대기 0 → 복습 자동 완료). 조회는 `begin transaction read only` 안에서 하고 같은 트랜잭션의 테이블 생성 시도가 `25006` 으로 거부되는 것까지 확인.

### 적용됨 (M10-A 철자 쓰기, 2026-12-08, `supabase/migrations/20261225000000_ssong_spelling.sql`)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_spell_sessions` | `user_id`, `lang`, `level`, `purpose`, `track`, `filled_from_daily`, `items` jsonb(단어 id·정답 단어·뜻), `status`(started/submitted), `completed`, `created_at`, `submitted_at` | RLS 켜고 정책·권한 없음(RPC 전용) |
| `ssong_spell_results` | PK(session_id, ord), `word_id`, `user_id`, `answered`, `correct`, `answered_at`, `created_at` — **입력한 글자 열이 없다** | RLS 켜고 정책·권한 없음(RPC 전용) |
| `ssong_xp_events` 변경 | `spell_session_id` 추가(FK), 세션 id 다섯 가지 중 정확히 하나, kind 에 'spell'·'spell_bonus' 추가(철자 세션에만), unique(spell_session_id, kind) | 기존과 같음 |
| `ssong_spell_rules`, `ssong_spell_normalize`, `ssong_spell_check` | 규칙 값(10/20/300/10, 입력 최대 64자), 정규화(앞뒤 공백 제거 + 소문자), 채점 | 내부 전용 |
| `ssong_spell_xp_today`, `ssong_spell_pick`, `ssong_spell_payload`, `ssong_spell_answer_result`, `ssong_spell_result` | 오늘 철자 XP, 단어 고르기, 시작·답변·마감 응답 | 내부 전용 |
| `ssong_start_spelling()`, `ssong_answer_spelling(uuid, int, text)`, `ssong_finish_spelling(uuid)` | 시작·답변·마감 (SECURITY DEFINER, search_path = '') | authenticated만 |
| `ssong_streak`·`ssong_get_dashboard` (교체, 바탕 = 20261222000000) | 출석에 철자 쓰기 완료 마감 포함, 잔디에 철자 쓰기 단어 수 포함(응답 키 그대로) | 기존과 같음 |
- 줄 수 763, SHA-256(LF 기준) `3d305d181c9feeb27c13f2c160bc336e31e988ef9098d2ee185306613bf65cca`.
- 새 응답에는 `user_id` 를 넣지 않는다. 앱 전체가 쓰는 프로필 조회는 건드리지 않는다(D-064). 데이터 INSERT/UPDATE/DELETE 문은 없다.
- R-22: 학습 탭의 새 화면이 새 RPC 를 읽으므로 **마이그레이션 먼저 → 화면 배포 나중**. 화면이 먼저 나가도 철자 쓰기 화면만 "시작하지 못했어요"(다시 시도)가 뜨고 다른 화면은 영향이 없다(기존 RPC 응답 모양이 바뀌지 않음). 이번에는 마이그레이션을 먼저 적용한 뒤 화면을 배포했다.
- 적용 후 읽기 확인(2026-12-08): 적용 직전 줄 수 763·SHA-256(LF) `3d305d18…` 재계산해 일치 확인(작업 사본이 LF 라 원본 해시도 같음), 드라이런 대상 1건만 확인 후 `db push --yes`. `npm run db:snapshot -- --json` 적용 전후 비교: 이력 25 → **26**(마지막 20261225000000), `ssong_` 함수 67 → **78**(authenticated 실행 26 → **29**, anon 0 그대로). 새 11개를 뺀 서명 목록 md5 가 적용 전 값 `f3edb0b7…`(67개)과 같아 **추가 11개·삭제 0개·기존 서명 불변**. 적용 후 전체 서명 md5 `a1d33872…`. 새 RPC 3개는 SECURITY DEFINER·`search_path=""`·authenticated 만 실행(anon 호출은 `42501`), 내부 함수 8개는 PUBLIC·anon·authenticated 모두 실행 불가(authenticated 호출 `42501`). 테이블 21 → **23** 전부 RLS, 새 테이블 2개는 정책 0·클라이언트 권한 없음·행 0(authenticated·anon 직접 조회 `42501`). `ssong_xp_events.spell_session_id`(uuid)와 제약 `spell_kind_check`·`spell_session_kind_key`·FK, 교체 제약 `kind_check`·`one_session_check` 존재. **불변 확인**: 기존 테이블 21개 행 수, 콘텐츠 수(단어 918·word_tracks 1510·문장 600·sentence_tracks 916)와 콘텐츠 md5 5개, 토이 4범주 md5(테이블 8·컬럼 40·정책 22·함수 3), 사용자 활동(프로필 4·설정 4·친구 2·단어 세션 31·말하기 3·문장 만들기 1·문장 퀴즈 2·SRS 단어 140·문장 10), XP 46행·2545XP·kind별 개수 모두 적용 전과 같다. **교체 함수 확인**: 사용자 4명(프로필 순) 모두 JWT 클레임 + `authenticated` 역할로 부른 `ssong_get_dashboard` 전체 응답(키 14개)과 `ssong_streak` 값이 적용 전과 **완전히 같다**. 조회는 `begin transaction read only` 안에서 하고 같은 트랜잭션의 테이블 생성 시도가 `25006` 으로 거부되는 것까지 확인.

### 이후 (개념 초안 — 진행하며 확정, 모두 `ssong_` 접두어)
- `ssong_profiles` 확장: 현재 레벨, 환경설정(테마, 효과음)
- `languages`, `tracks`, `levels`, `units`: 학습 구조 (언어 코드 en/ja, 트랙 태그)
- `items`: 학습 항목(단어/문장), 언어 코드, 레벨, 한국어 뜻, 예문
- `item_tracks`: 항목과 트랙의 다대다 연결
- ~~`user_item_state`, `review_logs`~~ → M2-A `ssong_user_words`, `ssong_study_logs`(복습 기록도 같은 테이블, 세션 kind로 구분)
- ~~`xp_events`, `streaks`, `friendships`, 주간 랭킹 뷰~~ → M3-A `ssong_xp_events`(연속 출석은 이 기록에서 계산), `ssong_friendships`, 랭킹 RPC
모든 테이블에 RLS. 사용자 데이터는 본인만 읽고 쓰며, 랭킹용 최소 정보만 친구에게 공개한다.

## 외부 서비스 제약 (2026-11-30 확인, 변경될 수 있음)
| 서비스 | 확인된 내용 | 출처 |
|---|---|---|
| GitHub Pages | GitHub Free에서는 퍼블릭 저장소에서 사용 가능, 비공개 저장소는 유료(Pro 이상). 정적 호스팅만 가능, 사이트는 인터넷에 공개됨. 비밀번호·카드번호 전송 같은 민감한 거래용으로 쓰지 말라는 안내가 있음. 사이트 크기 1GB 제한. 빌드는 GitHub Actions 사용 | docs.github.com (GitHub Pages 소개·제한·플랜 문서) |
| Supabase 무료 플랜 | 활성 프로젝트 2개, 프로젝트당 DB 500MB, 파일 1GB, egress 5GB, 월간 활성 사용자 5만. **7일 동안 활동이 거의 없으면 자동 일시정지**(대시보드에서 복구 가능, 1년 이내). Pro($25/월)는 일시정지 없음 | supabase.com/pricing, supabase.com/docs/guides/platform/free-project-pausing |
| iOS 음성 인식 | Safari 14.1부터 `webkitSpeechRecognition` 지원, Siri/받아쓰기 활성화가 필요하다는 자료가 있음. **홈 화면에 추가한 PWA 모드에서의 지원 여부는 자료가 엇갈림**(2021년 자료와 브라우저 지원표는 미지원, 일부 자료는 지원이라고 주장, WebKit 버그 #225298 논의가 이어짐) → 실기기 검증 필수 | caniuse 계열 지원표, mobilexweb.com, whatpwacando.today, bugs.webkit.org/show_bug.cgi?id=225298 |

## 보안 원칙
- 퍼블릭 저장소: 비밀 키 커밋 금지, `.env*`는 gitignore, `.env.example`만 커밋.
- 클라이언트에는 공개용 anon 키만. 접근 통제는 RLS가 담당한다(자세한 원칙은 위 "DB 한눈에 보기 → 서버 권한 원칙").
- 가입은 DB 함수(`ssong_register`)로 검증한다. 자유 가입이라 로그인한 카카오 계정이면 누구나 가입할 수 있다(R-15).
- DB 접속 문자열(`DATABASE_URL`)은 마이그레이션 적용용으로 `.env.local`에만 두며 화면 코드·CI·문서에서 참조하지 않는다.

## 향후 이전 계획
도메인 구입 후 Cloudflare Pages로 이전(서버 기능이 필요하면 그때 함께 도입). Supabase는 그대로 유지한다.
