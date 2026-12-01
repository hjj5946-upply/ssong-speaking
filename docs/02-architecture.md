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

## 현재 폴더 구조 (M1-A 기준, 2026-12-01)
```
src/
  app/
    layout.tsx           AuthProvider 로 전체를 감싼다
    page.tsx             / 메인(랜딩) — 로그인 상태에 따라 온보딩/홈으로 분기
    auth/callback/       /auth/callback/ OAuth 복귀(코드 교환) + 오류 안내
    onboarding/          /onboarding/ 닉네임 가입(자유 가입)
    home/                /home/ 임시 홈(보호 페이지)
    lab/speech/          음성 실험 페이지(M0)
    manifest.ts, icon.png, apple-icon.png
  components/            Icons, ThemeToggle, RegisterServiceWorker
  features/
    auth/                AuthProvider(세션·프로필 Context), useAuthGate/useRequireAuth(화면 분기),
                         Landing, AuthCallback, Onboarding, TempHome, components(카카오 버튼, 로딩, 오류)
    speech-lab/          SpeechLab.tsx (음성 실험 화면)
  lib/
    auth/signup.ts       닉네임 검증·가입 결과 코드(순수 함수, DB 규칙과 동일) + 단위 테스트. 초대 코드 함수는 미사용(초대제 복귀용)
    supabase/client.ts   Supabase 브라우저 클라이언트 단일 인스턴스(공개 env 2개만 사용, 없으면 null)
    basePath.ts          하위 경로 환경변수
    theme.ts             테마 저장·적용, 첫 렌더용 인라인 스크립트
    similarity/          문장 일치율(순수 함수) + 단위 테스트
    speech/              SpeechProvider 인터페이스, 브라우저 구현, 진단, 리포트 텍스트
  styles/                tokens.css(디자인 토큰, 카카오 버튼 전용 --kakao-*), globals.css
supabase/migrations/     DB 마이그레이션 SQL (ssong_ 객체만)
public/                  sw.js, icons/, .nojekyll
scripts/gen-icons.py     임시 아이콘 생성 (Pillow 필요)
.github/workflows/deploy.yml
```
사용 버전: Next 16.4.x, React 19.3.x, TypeScript 5.9.x, ESLint 9.39.x, Vitest 5.1.x, @supabase/supabase-js 2.120.x, Node 22.12 이상.

## 인증 흐름 (M1-A)
```
[랜딩 /] --카카오로 시작하기--> signInWithOAuth(kakao, PKCE, scopes: profile_nickname profile_image)
   → 카카오 동의 → Supabase(/auth/v1/callback) → [/auth/callback/?code=…]
   → exchangeCodeForSession(code) → 세션 저장(localStorage)
   → ssong_profiles 에서 본인 행 조회(RLS)
        ├ 없음 → [/onboarding/] 닉네임 → rpc ssong_register → ok → [/home/]
        └ 있음 → [/home/]
```
- 모든 판단은 클라이언트에서 한다(정적 export: 미들웨어·SSR 없음). 정적 HTML의 첫 화면은 "불러오는 중"이라 로그인한 사람에게 랜딩이 번쩍 보이지 않는다.
- 인증 상태는 `AuthProvider`(React Context)가 `onAuthStateChange`를 구독해 제공한다. 상태: `misconfigured`(env 없음) / `loading` / `signedOut` / `signedIn`(+ 프로필 `loading`/`none`/`ready`/`error`).
- 화면 분기는 `routeForAuth()` 한 곳에서 정한다: 비로그인 → `/`, 가입 전 → `/onboarding/`, 가입 완료 → `/home/`. 보호 페이지는 `useRequireAuth()`를 쓴다.
- 복귀 주소는 `origin + NEXT_PUBLIC_BASE_PATH + /auth/callback/`. Supabase Redirect URLs 허용 목록에 로컬·배포 주소를 모두 등록해야 한다(등록이 없으면 Supabase가 Site URL, 즉 토이 프로젝트 주소로 보낸다).
- 클라이언트 env는 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` 두 개뿐. 비어 있으면 앱은 죽지 않고 랜딩에 안내를 띄운다.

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
// src/lib/srs — 처음엔 단순 방식, 이후 FSRS 등으로 교체 (M2)
interface Scheduler { next(state: CardState, grade: Grade, now: Date): CardState }
```

## 데이터 모델
### 적용 대상 (M1-A, `supabase/migrations/20261201000000_ssong_auth_invite.sql` 적용됨, `20261201010000_ssong_register.sql` 적용됨)
| 객체 | 내용 | 접근 |
|---|---|---|
| `ssong_profiles` | `user_id`(PK, auth.users 참조, on delete cascade), `nickname`(형식 check, `lower(nickname)` 유니크 인덱스), `created_at` | RLS: authenticated 본인 행 SELECT만. INSERT/UPDATE/DELETE 정책·권한 없음 |
| `ssong_register(p_nickname)` | 자유 가입(D-037). SECURITY DEFINER, `search_path=''`. 결과 텍스트 코드: `ok`/`not_authenticated`/`already_registered`/`invalid_nickname`/`nickname_taken`. 동시 가입 unique_violation 처리 | EXECUTE는 authenticated만 |
| `ssong_invite_codes` (휴면) | `code`(PK, 대문자·숫자만), `note`, `created_at`, `used_by`, `used_at`. 초대제 복귀용으로 보존, 현재 사용 안 함 | RLS 켜고 정책 없음 + anon/authenticated 권한 회수 → 클라이언트 접근 불가 |
| `ssong_redeem_invite(p_code, p_nickname)` (휴면) | SECURITY DEFINER, `search_path=''`. 결과 텍스트 코드: `ok`/`not_authenticated`/`already_registered`/`invalid_nickname`/`nickname_taken`/`invalid_code`/`code_used` | EXECUTE는 authenticated만 |
- (휴면 함수) 코드 사용 처리는 `UPDATE … WHERE used_by IS NULL RETURNING` 한 문장으로 원자적. 프로필 INSERT가 중복으로 실패하면 같은 블록이라 코드 사용도 함께 되돌린다.
- 규칙(닉네임 2~12자, 휴면 코드 정규화)은 `src/lib/auth/signup.ts`에도 같은 내용이 있다(화면 안내용). 최종 판단은 DB.
- 초대 코드 발급: `docs/07-invite-codes.md` (휴면).

### 이후 (개념 초안 — 진행하며 확정, 모두 `ssong_` 접두어)
- `ssong_profiles` 확장: 현재 레벨, 환경설정(테마, 효과음)
- `languages`, `tracks`, `levels`, `units`: 학습 구조 (언어 코드 en/ja, 트랙 태그)
- `items`: 학습 항목(단어/문장), 언어 코드, 레벨, 한국어 뜻, 예문
- `item_tracks`: 항목과 트랙의 다대다 연결
- `user_item_state`: 사용자별 SRS 상태(다음 복습 시각, 간격 등)
- `review_logs`: 정답/오답 기록 (추가만 가능, 수정 불가)
- `xp_events`, `streaks`: 노력 기반 점수와 연속 출석
- `friendships`, 주간 랭킹 뷰
모든 테이블에 RLS. 사용자 데이터는 본인만 읽고 쓰며, 랭킹용 최소 정보만 친구에게 공개한다.

## 외부 서비스 제약 (2026-11-30 확인, 변경될 수 있음)
| 서비스 | 확인된 내용 | 출처 |
|---|---|---|
| GitHub Pages | GitHub Free에서는 퍼블릭 저장소에서 사용 가능, 비공개 저장소는 유료(Pro 이상). 정적 호스팅만 가능, 사이트는 인터넷에 공개됨. 비밀번호·카드번호 전송 같은 민감한 거래용으로 쓰지 말라는 안내가 있음. 사이트 크기 1GB 제한. 빌드는 GitHub Actions 사용 | docs.github.com (GitHub Pages 소개·제한·플랜 문서) |
| Supabase 무료 플랜 | 활성 프로젝트 2개, 프로젝트당 DB 500MB, 파일 1GB, egress 5GB, 월간 활성 사용자 5만. **7일 동안 활동이 거의 없으면 자동 일시정지**(대시보드에서 복구 가능, 1년 이내). Pro($25/월)는 일시정지 없음 | supabase.com/pricing, supabase.com/docs/guides/platform/free-project-pausing |
| iOS 음성 인식 | Safari 14.1부터 `webkitSpeechRecognition` 지원, Siri/받아쓰기 활성화가 필요하다는 자료가 있음. **홈 화면에 추가한 PWA 모드에서의 지원 여부는 자료가 엇갈림**(2021년 자료와 브라우저 지원표는 미지원, 일부 자료는 지원이라고 주장, WebKit 버그 #225298 논의가 이어짐) → 실기기 검증 필수 | caniuse 계열 지원표, mobilexweb.com, whatpwacando.today, bugs.webkit.org/show_bug.cgi?id=225298 |

## 보안 원칙
- 퍼블릭 저장소: 비밀 키 커밋 금지, `.env*`는 gitignore, `.env.example`만 커밋.
- 클라이언트에는 공개용 anon 키만. 접근 통제는 RLS가 담당.
- 가입은 DB 함수(`ssong_register`)로 검증한다. 자유 가입이라 로그인한 카카오 계정이면 누구나 가입할 수 있다(R-15).
- DB 접속 문자열(`DATABASE_URL`)은 마이그레이션 적용용으로 `.env.local`에만 두며 화면 코드·CI·문서에서 참조하지 않는다.

## 향후 이전 계획
도메인 구입 후 Cloudflare Pages로 이전(서버 기능이 필요하면 그때 함께 도입). Supabase는 그대로 유지한다.
