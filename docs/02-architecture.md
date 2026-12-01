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
- M0에는 Supabase가 없다. M1부터 연동한다.

## 기술 선택
| 영역 | 선택 | 메모 |
|---|---|---|
| 언어 | TypeScript(strict) | 프론트와 서버 로직(Edge Functions) 모두 TS, DB는 SQL |
| 프레임워크 | Next.js(App Router) + React | `output: 'export'`로 정적 배포 |
| 패키지 매니저 | npm | |
| 백엔드 | Supabase | 표준 Postgres라 필요하면 이전 가능 |
| PWA | 수동 구현(manifest + 최소 service worker) | 라이브러리는 정적 export와 충돌 가능성이 있어 보류 |
| 호스팅 | GitHub Pages → (도메인 구입 후) Cloudflare Pages | |

## 현재 폴더 구조 (M0 뼈대 기준, 2026-12-01)
```
src/
  app/                 layout.tsx, page.tsx(홈), manifest.ts, lab/speech/page.tsx, icon.png, apple-icon.png
  components/          Icons, ThemeToggle, RegisterServiceWorker
  features/speech-lab/ SpeechLab.tsx (음성 실험 화면)
  lib/
    basePath.ts        하위 경로 환경변수
    theme.ts           테마 저장·적용, 첫 렌더용 인라인 스크립트
    similarity/        문장 일치율(순수 함수) + 단위 테스트
    speech/            SpeechProvider 인터페이스, 브라우저 구현, 진단, 리포트 텍스트
  styles/              tokens.css(디자인 토큰), globals.css
public/                sw.js, icons/, .nojekyll
scripts/gen-icons.py   임시 아이콘 생성 (Pillow 필요)
.github/workflows/deploy.yml
```
사용 버전(뼈대 기준): Next 16.4.x, React 19.3.x, TypeScript 5.9.x, ESLint 9.39.x, Vitest 5.1.x, Node 22.12 이상.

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
| 초대 코드 검증 | DB 함수(RPC). 클라이언트에서 검증하지 않는다 |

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

## 데이터 모델 (개념 초안 — M1 직전 회의에서 확정)
아래는 방향만 정리한 것이며 확정된 스키마가 아니다.
- `profiles`: 사용자, 닉네임, 현재 레벨, 환경설정(테마, 효과음)
- `languages`, `tracks`, `levels`, `units`: 학습 구조 (언어 코드 en/ja, 트랙 태그)
- `items`: 학습 항목(단어/문장), 언어 코드, 레벨, 한국어 뜻, 예문
- `item_tracks`: 항목과 트랙의 다대다 연결
- `user_item_state`: 사용자별 SRS 상태(다음 복습 시각, 간격 등)
- `review_logs`: 정답/오답 기록 (추가만 가능, 수정 불가)
- `xp_events`, `streaks`: 노력 기반 점수와 연속 출석
- `invites`: 초대 코드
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
- 초대 코드 가입은 DB 함수로 검증한다.

## 향후 이전 계획
도메인 구입 후 Cloudflare Pages로 이전(서버 기능이 필요하면 그때 함께 도입). Supabase는 그대로 유지한다.
