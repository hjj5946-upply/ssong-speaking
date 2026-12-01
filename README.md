# 쏭스피킹

친구·연인과 함께 쓰는 개인용 영어 학습 웹서비스. 듀오링고의 게임화·친구 경쟁과 말해보카의 개인별 어휘·반복 복습(SRS)을 결합해, 재미있게 경쟁하면서 실제 영어 실력을 높이는 것이 목표입니다. 반응이 좋으면 정식 론칭도 염두에 둡니다.

> 현재 상태: **M0 뼈대 제공 완료** (기획자가 만든 실행 가능한 기본 구성). 다음은 Claude Code의 인수·검증, GitHub Pages 실배포, 그리고 갤럭시·아이폰 실기기 음성 테스트입니다. 아직 학습 기능은 없습니다.

## 지금 들어 있는 것 (M0)
| 기능 | 위치 |
|---|---|
| Next.js(App Router) + TypeScript strict, 정적 export, 하위 경로(basePath) 지원 | `next.config.ts` |
| 디자인 토큰(라이트/다크 색 변수)과 테마 전환(라이트·다크·시스템, 기본 라이트, 깜빡임 방지) | `src/styles/tokens.css`, `src/lib/theme.ts`, `src/components/ThemeToggle.tsx` |
| PWA 기본: manifest, 임시 아이콘, 최소 service worker(오프라인 캐싱 없음) | `src/app/manifest.ts`, `public/sw.js`, `public/icons/` |
| 홈 화면(토큰 미리보기) | `src/app/page.tsx` |
| 음성 실험 페이지 `/lab/speech`: 듣기(TTS), 말하기 인식(STT), 일치율, 진단 정보, 결과 복사 | `src/features/speech-lab/`, `src/lib/speech/` |
| 문장 일치율 계산(순수 함수)과 단위 테스트 | `src/lib/similarity/` |
| GitHub Pages 자동 배포 워크플로 | `.github/workflows/deploy.yml` |

## 실행·빌드
필요 환경: **Node.js 22.12 이상**, npm

```bash
npm install        # 의존성 설치
npm run dev        # 개발 서버 → http://localhost:3000
npm run lint       # 린트
npm run typecheck  # 타입 검사
npm test           # 단위 테스트
npm run build      # 정적 export → out/ 폴더 생성
```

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
3. `main` 브랜치에 푸시하면 `.github/workflows/deploy.yml`이 lint·타입 검사·테스트·빌드를 거쳐 배포합니다. 빌드 때 `NEXT_PUBLIC_BASE_PATH`가 `/저장소명`으로 자동 설정됩니다.
4. 배포가 끝나면 `https://<아이디>.github.io/<저장소명>/` 으로 접속합니다. 음성 실험은 `/lab/speech/` 입니다.
5. 저장소 이름이 `<아이디>.github.io` 인 사용자 사이트라면 워크플로의 `NEXT_PUBLIC_BASE_PATH` 값을 빈 값으로 바꿉니다.

## 한눈에 보기
| 항목 | 내용 |
|---|---|
| 학습 범위 (1차) | 어휘 + 문장 따라 말하기 |
| 복습 | 사용자별 간격 반복(SRS) |
| 게임화 | XP, 연속 출석, 주간 친구 랭킹 (이후 1:1 대결, 리그) |
| 트랙 | 영어 일상 회화, 토익형 대비 (일본어는 구조만 대비) |
| 플랫폼 | 모바일 우선 웹(PWA), 갤럭시·아이폰 모두 지원 |
| 기술 | TypeScript, Next.js(정적 export), Supabase(Postgres, 인증) — Supabase는 M1부터 |
| 호스팅 | 초기 GitHub Pages(퍼블릭 저장소) → 도메인 구입 후 Cloudflare Pages |
| 테마 | 라이트(기본) / 다크 / 시스템, 메인 색 버터 옐로 `#FFC83D` |

## 문서 안내
| 문서 | 내용 |
|---|---|
| `GUIDELINES.md` | 프로젝트 지침 전체 (기획 대화의 지침 사본) |
| `CLAUDE.md` | Claude Code가 항상 따르는 개발 규칙 |
| `docs/00-overview.md` | 프로젝트 개요 |
| `docs/01-decisions.md` | 결정 로그 (확정 사항과 이유) |
| `docs/02-architecture.md` | 기술 구조, 현재 폴더 구조, 외부 서비스 제약 |
| `docs/03-roadmap.md` | 마일스톤 M0~M5와 완료 기준 |
| `docs/04-design-system.md` | 색·테마·레이아웃 규칙 |
| `docs/05-prompt-templates.md` | 프롬프트·보고 형식 |
| `docs/06-open-issues.md` | 미정 사항과 리스크 |
| `docs/prompts/M0.md` | M0 인수·검증 프롬프트 (Claude Code에 전달) |
| `docs/m0-test-report.md` | M0 실기기 테스트 보고서 틀 (사용자가 채움) |

## 작업 방식
총괄(사용자) ↔ 기획자(Claude 대화) ↔ 개발(Claude Code)의 3자 체제입니다. 기획자가 최초 뼈대와 프롬프트를 만들고, 사용자가 Claude Code에 전달하면, Claude Code가 구현·검증해 보고하고, 기획자가 보고를 검토합니다. 자세한 내용은 `GUIDELINES.md` 2번과 `docs/05-prompt-templates.md`를 보세요.

## 보안 주의
저장소가 퍼블릭이므로 비밀 키를 절대 커밋하지 않습니다. 클라이언트에는 Supabase 공개용(anon) 키만 쓰고, 데이터 보호는 RLS(Row Level Security)로 합니다. `.env*` 파일은 `.gitignore`에 있고 `.env.example`만 커밋합니다.
