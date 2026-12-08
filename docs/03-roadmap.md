# 03. 로드맵

초기 버전을 먼저 만들고, 세부 설계는 진행하며 확정한다. 완료 기준을 모두 채우면 다음 단계로 넘어간다. 체크박스는 Claude Code가 작업 후 갱신한다. 체크는 근거(커밋, 적용 기록, 배포 확인)가 있는 항목만 한다.

## 상태 요약 (2026-12-03 기준)
| 단계 | 구현 | DB 적용 | 화면 배포 | 남은 것 |
|---|---|---|---|---|
| M0 뼈대·배포·음성 실험 | 완료 | 해당 없음 | 완료 | 실기기 테스트 4종 기록(`docs/m0-test-report.md` 미작성) |
| M1 가입·온보딩·단어 학습 | 완료 | 완료 | 완료 | 수동 검증 체크리스트, 정식 맛보기 나머지 목적 |
| M2 복습·퀴즈 유형 | 완료 | 완료 | 완료 | DB 연동 E2E·실기기 확인 |
| M3 XP·출석·랭킹 | 완료 | 완료 | 완료 | DB 연동 확인·실기기 확인 |
| M4 말하기 연습 | 완료 | 완료 | 완료 | 목업 화면 확인, 실기기 확인 |
| M5-A 친구 관리·R-25·콘텐츠 3차 | 완료 | 완료 | 완료 | 실기기 확인, 두 계정 친구 흐름 통합 확인 |
| M5-B 닉네임 변경·아바타 | 완료 | 완료 | 완료 | 목업 화면 확인, 실기기 확인 |
| M5 콘텐츠 투입 | 1차 분량(단어 618·문장 250) | 완료 | 해당 없음 | 레벨 정확도 검수 방법 (문장 확대는 M8-A) |
| M6-A 문장 만들기 | 완료 | 완료 | 완료 | 목업 화면 확인, 실기기 확인 |
| M7-A 전체 랭킹·공개 설정 | 완료 | 완료 | 완료 | 목업 화면 확인, 실기기 확인, 두 계정 통합 확인 |
| M8-A 콘텐츠 2차 확대 + 함수 정리 | 완료(단어 918·문장 370, 미사용 함수 삭제) | 완료 | 해당 없음 | 레벨 정확도 검수, 실사용 반응 보기 |
| M9-A 문장 퀴즈·문장 복습 | 완료 | 완료 | 완료 | 목업 화면 확인, 실기기 확인, 실사용 확인 |
| M9-B-1 문장 콘텐츠 3차 확대 | 완료(문장 600·레벨당 100) | 완료 | 해당 없음 | 레벨 정확도 검수, 실사용 반응 보기 |
| M9-B-2 오늘의 학습 체크리스트 | 완료 | 완료 | 완료 | 목업 화면 확인, 실기기 확인, 실사용 확인 |

"화면 배포 완료"의 근거: 각 단계 커밋의 GitHub Actions 실행(build·deploy)이 성공했고, 2026-12-03 배포 사이트(https://hjj5946-upply.github.io/ssong-speaking/)에서 해당 화면(`/learn/speaking/`, `/learn/build/`, `/me/`, `/ranking/`)이 200 으로 응답하며 배포 번들에 해당 RPC 이름이 들어 있음을 확인했다.

## M0. 뼈대 + 배포 + 음성 실험
목표: 프로젝트 기반을 만들고, 가장 큰 리스크인 "갤럭시·아이폰에서 말하기 인식이 되는가"를 실기기로 검증한다.
기획자가 뼈대를 제공했고(2026-12-01), 아래 중 `[x]`는 기획자 환경(Node 22, headless Chrome)에서 확인한 항목이다. Claude Code가 인수·검증 후 갱신한다.
- [x] Next.js + TypeScript 프로젝트, 정적 export 설정, basePath 환경변수 처리
- [x] GitHub Actions로 GitHub Pages 자동 배포 (2026-12-03 GitHub API 로 조회한 main 푸시 실행 17건(첫 커밋 `da18e28` ~ `a72be39`) 모두 성공)
- [x] PWA 기본(manifest, 임시 아이콘, 최소 service worker) — 설치 동작은 실기기에서 미검증
- [x] 디자인 토큰 + 라이트/다크/시스템 테마 (기본 라이트, 깜빡임 없음)
- [x] `/lab/speech` 실험 페이지: TTS, STT, 진단 정보, 결과 복사 — 실제 마이크·실기기 동작은 미검증
- [x] 문장 유사도 함수와 단위 테스트
- [x] README 실행·빌드·배포 방법 (Claude Code 인수 검증 대기)
- [ ] 실기기 테스트 4종 결과 기록(`docs/m0-test-report.md`, 사용자 수행)

M0 관문(Gate): 테스트 결과로 아래 중 하나를 결정한다.
1. 갤럭시·아이폰(설치 모드 포함) 모두 OK → 그대로 M1 진행
2. 아이폰 설치 모드만 안 됨 → 아이폰은 Safari 탭에서 말하기 사용 안내, 또는 대체 방식 검토
3. 아이폰 전반이 불안정 → 녹음 후 외부 음성 인식 API 방식으로 설계 변경 (서버 로직·비용 논의 필요)

## M1. 가입과 단어 학습
### M1-A. 랜딩 + 카카오 로그인 + 자유 가입(닉네임)
- [x] 랜딩(`/`)과 로그인 상태별 분기, 테마 토글, 음성 실험실 링크 유지 (링크는 M1-B-1 에서 약관·방침 링크로 교체)
- [x] 카카오 로그인(Supabase Auth OAuth, PKCE), `/auth/callback/` 처리·오류 안내
- [x] `/onboarding/` 초대 코드 + 닉네임 가입, 오류 구분 안내
- [x] 자유 가입 전환: `/onboarding/` 닉네임만, `ssong_register` RPC 사용, 초대 코드 휴면(D-037)
- [x] 마이그레이션 SQL 작성 (`20261201010000_ssong_register.sql`)
- [x] 자유 가입 마이그레이션 적용 (2026-12-01, 로컬 `db push`)
- [x] `/home/` 임시 홈 + 로그아웃, `useRequireAuth` 가드
- [x] 닉네임 검증·초대 코드 정규화 순수 함수 + 단위 테스트
- [x] 마이그레이션 SQL 작성 (`ssong_profiles`, `ssong_invite_codes`, `ssong_redeem_invite`, RLS)
- [x] 마이그레이션 적용 (2026-12-01, 로컬 `db push`)
- [ ] 카카오·Supabase 설정 후 수동 검증(`docs/m1a-manual-checklist.md`, 총괄 수행)
- [ ] GitHub Actions Variables 등록 후 배포 환경 로그인 확인

### M1-B-0. 게스트 온보딩 + 맛보기 1세트
- [x] 랜딩 [시작하기]/[이어서 하기] + [이미 계정이 있어요 → 카카오로 로그인]
- [x] `/start/` 계열: 언어(영어만 활성, SVG 국기) → 목적 5종 → 수준 Lv0~5, 진행 바·뒤로 가기, 로그인 상태면 홈으로
- [x] 짧은 테스트 `/start/test/`(8문항 계단식, 모르겠어요, 건너뛰기) + 순수 함수 모듈·단위 테스트
- [x] 맛보기 `/start/taste/`(카드 5 + 뜻 고르기 5 + 결과), 콘텐츠 폴백, TTS, 완료 표시로 반복 방지, 종료 화면 `/start/done/`
- [x] 게스트 상태 localStorage(`ssong_guest_v1`, 스키마 버전) + 가입 직후 이관, 홈에 서버 설정 표시
- [x] 개발용 임시 콘텐츠(`dev: true`): 레벨 테스트 36문항(정식 문항으로 교체됨), 맛보기 `en/daily/1`, `en/daily/2`
- [x] 마이그레이션 SQL 작성 (`20261202000000_ssong_user_settings.sql`)
- [x] 마이그레이션 적용 (2026-12-01, 로컬 `db push`, 읽기 확인 완료)
- [x] 정식 레벨 테스트 문항 투입(`content/placement/en.json`, 레벨당 8문항 × 6레벨 = 48문항)
- [x] 정식 맛보기 콘텐츠 daily Lv0~5 투입(`content/taste/en/daily/0~5.json`)
- [ ] 정식 맛보기 콘텐츠 나머지 목적×레벨(기획자 제공, 없으면 daily 폴백)
- [ ] 수동 검증(`docs/m1b0-manual-checklist.md`, 총괄 수행 — 카카오 이관, 갤럭시·아이폰)

### M1-B-1. 로그인 사용자 "오늘의 학습"
- [x] 프로젝트 폰트 적용(메이플스토리 OTF, D-045)
- [x] 마이그레이션 SQL 작성 (`20261203000000_ssong_learning.sql`: 단어·트랙·세션·기록, RPC 2개 + 내부 함수 1개) — PGlite로 실행·동작 검증
- [x] 마이그레이션 적용 (2026-12-01, 로컬 `db push`, 읽기 확인 완료. 단어 0행)
- [x] 단어 시드 생성 스크립트(`npm run seed:words`, 멱등 SQL) + 검증·SQL 생성 테스트
- [x] 정식 단어 시드 수령 → SQL 생성·보고 → 승인 후 적용 (2026-12-02, `20261204000000_ssong_words_seed.sql`, 단어 180·트랙 연결 314, 읽기 확인 완료)
- [x] 단어 확대 1차: Lv0~2 각 100개(신규 210) → 시드 2차 적용 (2026-12-02, `20261207000000_ssong_words_seed_2.sql`, 누적 단어 390·트랙 연결 617, 기존 단어 id·학습 기록 불변 읽기 확인 완료)
- [x] 하단 탭 5개, 홈(오늘의 학습·설정 요약), 학습 탭, 복습·랭킹 준비 중, 내 정보(설정 변경·효과음·테마·로그아웃)
- [x] 학습 세션: 카드 → 뜻 고르기 → 결과(한 세트 더/홈), 트랙 부족·소진·새로고침·TTS 실패 처리
- [x] 서버 설정·게스트 값 없으면 설정 화면(R-16 예비안, D-050)
- [x] 설정 변경 후 흐름 정리: 오늘의 학습 카드·세션에 현재 설정 표시, 카드의 [바꾸기]·학습 화면에서 바꾸면 저장 후 원래 화면(`/home/`·`/learn/`) 복귀, daily 채움 안내 문구 변경
- [ ] DB 연동 E2E(시드 적용 후, `docs/m1b1-manual-checklist.md`)
- [x] 반응형: PC는 왼쪽 사이드바·넓은 본문, 모바일은 하단 탭 유지
- [x] 랜딩 개편: 로그인 상태여도 항상 랜딩 → 히어로 [시작하기]로 진입, 특징·시작 방법·하단 CTA 섹션
- [x] 시작 방식 선택 화면 `/welcome/`(카카오로 시작 / 게스트로 먼저 해 보기), 랜딩 문구를 경쟁 대신 "함께" 톤으로
- [x] 히어로 좌우 교체: 왼쪽에 움직이는 심볼 로고(총괄 제작 `public/images/symbol_logo.png`), 오른쪽에 문구·CTA. 학습 화면 미리보기 카드 삭제
- [x] 히어로 이미지를 캐릭터(총괄 제작 `public/images/character_image.png` → `character_image.webp`)로 교체(2026-12-02). 헤더·사이드바 로고와 앱 아이콘은 그대로
- [x] 심볼 로고를 랜딩 상단·PC 사이드바 로고에도 적용(`BrandSymbol`)
- [x] 앱 아이콘·공유 카드도 심볼 로고로 교체("쏭" 글자 아이콘과 생성 스크립트 삭제)
- [x] 라이트 배경을 크림(#FFFBF0)에서 거의 흰색(#FBFAF7)으로, 로고 글자 크기 확대
- [x] 약관·방침: 랜딩 최하단 링크 + `/legal/terms/`, `/legal/privacy/` 상세 페이지. 랜딩의 음성 실험실 링크 제거(페이지는 유지)
- [x] SEO·공유 카드: 제목·설명·키워드, OG/트위터 메타, 페이지별 canonical, `sitemap.xml`·`robots.txt`, 공유 카드 이미지 `public/og.png`(생성 스크립트 `npm run og:image`)
- [ ] 실제 배포 주소에서 카카오톡 공유 카드 확인(총괄 — 배포 후 카카오 캐시 삭제 필요)
- [ ] PC·모바일 화면 수동 확인(총괄)

### M1 나머지
- ~~초대 코드 가입·로그인~~ → M1-A
- ~~레벨 선택(또는 간단한 레벨 테스트)~~ → M1-B-0. ~~로그인 사용자 단어 카드 학습, 퀴즈~~ → M1-B-1
- ~~하단 탭 5개 뼈대, 환경설정(테마, 효과음)~~ → M1-B-1
- 선행: M1 직전 데이터 설계 회의, Supabase 프로젝트 생성

## M2. 복습(SRS)
- 틀린 단어 사용자별 복습, 교체 가능한 스케줄러 모듈, 복습 큐 화면

### M2-A. 복습 + 서버 정답 판정 + 홈 대시보드
- [x] 마이그레이션 SQL 작성 (`20261205000000_ssong_review.sql`: `ssong_user_words`, 세션 `kind`·`quiz`, 기록 `choice`, 간격 함수 `ssong_srs_next`, 복습 시작·제출 교체·대시보드 RPC, 기존 기록으로 복습 상태 채우기) — PGlite DB 테스트(`supabase/tests/review.db.test.ts`, 20개, `npm test`에 포함)
- [x] 마이그레이션 적용 완료(2026-12-02 11:15 KST, 로컬 `db push`)
- [x] 간격 반복: 상자 0~5(바로/1/3/7/14/30일, KST 날짜 기준), 맞히면 +1·틀리면 0, 교체 단위는 SQL 함수 하나
- [x] 서버 정답 판정(R-19): 보기·정답은 서버가 만들어 세션에 저장, 시작 응답에 정답 표시 없음, 화면은 보기 번호만 제출
- [x] 복습 탭(대기 수, [복습 시작], 0개 안내)·복습 세션(카드 없이 뜻 고르기, 이어하기, 결과·다음 복습 예정, 한 세트 더)
- [x] 새 단어 세트 결과에도 다음 복습 예정 표시
- [x] 홈 대시보드: 오늘 학습 수, 복습 대기·[복습 시작], 누적, 레벨별 진척, 최근 12주 잔디(4단계, 칸별 날짜·수 텍스트, 범례) — 서버 RPC 하나
- [x] 목업 응답 기반 화면 E2E(홈 라이트·다크, 복습 탭·세션·0개, 새 단어 세션)
- [ ] DB 연동 E2E·실기기 확인(적용 후 `docs/m2-manual-checklist.md`)

### M2-B. 퀴즈 유형 추가 (뜻 → 단어, 예문 빈칸)
- [x] 마이그레이션 SQL 작성 (`20261208000000_ssong_quiz_types.sql`: 유형 선택 `ssong_pick_quiz_type`(비율 상수 한 곳), 예문 빈칸 `ssong_blank_example`, 문제 만들기 `ssong_build_question`·`ssong_build_typed_quiz`, 세션 응답·새 단어 시작·복습 시작·제출 교체, `quiz_type` 허용 값 확장) — PGlite DB 테스트(`supabase/tests/quizTypes.db.test.ts`, 22개)
- [x] 화면: 유형별 문제(뜻 고르기 / 단어 고르기 / 예문 빈칸), 보기 높이 60px, 고른 보기 "선택" 표시, 이전 형식(type 없음) 응답 호환
- [x] 목업 응답 기반 화면 확인(390px, 라이트·다크, 새 단어·복습·이전 형식)
- [x] 화면 배포 → 마이그레이션 적용 → 읽기 확인 (2026-12-02, 화면 먼저 배포 후 로컬 `db push`로 퀴즈 유형 `20261208000000` + 시드 3차 `20261209000000` 적용: 단어 600·트랙 연결 1040(당시 값. M5-A 4차 시드 후 618·1076), 기존 단어 id·학습 기록 불변, 새 함수 4개 내부 전용, RLS·정책·토이 객체 불변)
- [ ] 실기기 확인(한 손 조작, 빈칸 표시)

## M3. 게임화
- XP, 연속 출석, 주간 친구 랭킹 (서버 계산, 주간 초기화)
- 마스코트 재논의

### M3-A. XP + 연속 출석 + 주간 친구 랭킹
- [x] 마이그레이션 SQL 작성 (`20261206000000_ssong_gamification.sql`: `ssong_xp_events`·`ssong_friend_codes`·`ssong_friendships`·`ssong_friend_code_failures`, XP 값 함수 `ssong_xp_for`, 제출·결과·대시보드 교체, 친구 코드·친구 추가·주간 랭킹 RPC, 기존 기록으로 XP 채우기) — PGlite DB 테스트(`supabase/tests/gamification.db.test.ts`, 29개)
- [x] 마이그레이션 적용 완료(2026-12-02 14:08 KST, 로컬 `db push`, 읽기 확인 완료: 새 테이블 4개 RLS·정책·권한, RPC 권한, 토이 객체·기존 ssong_ 행 수 불변, 백필 XP 6행)
- [x] 랭킹 탭: 이번 주 순위표(닉네임·XP·연속 출석, 나 강조), 내 친구 코드·복사(실패 시 길게 눌러 복사 안내), 친구 코드 입력. 친구가 없으면 코드 안내 중심
- [x] 홈: 연속 출석(불꽃 아이콘·일수·오늘 출석 여부 문구), 오늘 XP, 이번 주 XP
- [x] 세트 결과(새 단어·복습): 이번 세트 XP(+정답, +보너스, 합계) + 효과음 켬일 때 획득음
- [x] 목업 응답 기반 화면 확인(390px, 라이트·다크, M3 적용 전 서버 응답 호환)
- [ ] DB 연동 확인·백필 결과 확인(적용 후)
- [ ] 실기기 확인(획득음, 카카오톡 인앱 코드 복사)

## M4. 문장 따라 말하기
- 문장 듣기 → 따라 말하기 → 인식 결과 비교 점수

### M4-A. 말하기 연습
- [x] 문장 시드 SQL 생성 (`npm run seed:sentences` → `20261211000000_ssong_sentences_seed.sql`: 문장 240개, 트랙 연결 424개 — 당시 값. M5-A 2차 시드 후 250개·444개)
- [x] 마이그레이션 SQL 작성 (`20261210000000_ssong_speaking.sql`: 문장·트랙·말하기 세션·결과 테이블, XP 기록 확장, 채점·상한·시작·제출 함수, 출석·대시보드 교체) — PGlite DB 테스트(`supabase/tests/speaking.db.test.ts`)
- [x] 채점 미리보기(`src/lib/speaking/score.ts`)와 서버 채점의 공용 벡터 일치 테스트
- [x] 화면: 학습 탭 카드 2개, `/learn/speaking/` 세션(듣기·말하기·추정 점수·재시도·건너뛰기, 자기 평가 자동·수동 전환, 오류 안내), 결과(통과 수·XP·상한 안내·문장별 결과)
- [ ] 목업 응답 기반 화면 확인(390px, 라이트·다크)
- [x] 마이그레이션 적용 → 읽기 확인 (2026-12-02, 응답 모양이 바뀌는 기존 RPC가 없어 적용 먼저 → 화면 배포 순서. 로컬 `db push`로 `20261210000000` + `20261211000000` 적용: 새 테이블 4개 RLS, 정책은 결과 테이블 본인 조회 1개, 새 RPC 2개 authenticated만·내부 함수 7개 실행 권한 없음, 문장 240·트랙 연결 424, 기존 XP 기록 6행·300XP와 단어 600 불변, 토이 객체 불변 — 당시 값)
- [x] 화면 배포 확인 (커밋 `3ab475a`, GitHub Actions build·deploy 성공 2026-12-02 15:50 KST. 2026-12-03 배포 사이트 `/learn/speaking/` 200·번들에 `ssong_start_speaking` 확인)
- [ ] 실기기 확인(갤럭시 크롬, 아이폰 사파리·홈 화면 설치, 카카오톡 인앱: 마이크 권한 거부·무음·네트워크 오류·자기 평가 진행)

## M5. 친구 관리 + 보안 정리 + 콘텐츠 투입
- 영어 일상 회화 + 토익형 오리지널 콘텐츠 대량 생성·검수·입력 (레벨당 약 100개부터)
- 레벨 정확도 검수 방법 확정 (미완)
- 1차 분량(적용됨): 단어 618개(Lv0~4 각 100, Lv5 118, 트랙 연결 1076), 문장 250개(Lv0~4 각 40, Lv5 50, 트랙 연결 444).
- 2차 분량(M8-A, 적용됨 2026-12-04): 단어 918개(Lv0~4 각 150, Lv5 168, 트랙 연결 1510), 문장 370개(Lv0~4 각 60, Lv5 70, 트랙 연결 629). 트랙 연결 수는 각 항목 `tracks` 길이의 합이다. 집필 규칙 검사는 `npm run validate:content`(R-27: 일부 규칙이 느슨함 → 신규 항목은 느슨한 쪽을 쓰지 않고 엄격 규칙으로 썼다, D-066)
- 3차 분량(M9-B-1, 적용됨 2026-12-05): 문장 **600개**(레벨당 100, 트랙 연결 916). 단어는 918개 그대로. 트랙은 Lv0~1 daily + travel 만, Lv2~5 는 business·exam 각 12개 이상(실제로는 business 20~24, exam 17~27)(D-073)

### M5-A. 친구 관리 + R-25 + 콘텐츠 3차
- [x] 친구 삭제·인원 상한 마이그레이션 (`20261212000000_ssong_friends_manage.sql`: `ssong_friend_limit`(30) 신규, `ssong_remove_friend`(닉네임으로 양쪽 삭제) 신규, `ssong_add_friend`·`ssong_weekly_ranking` 교체) — PGlite DB 테스트(`supabase/tests/friends.db.test.ts`)
- [x] R-25 마이그레이션 (`20261213000000_ssong_words_lockdown.sql`: `ssong_words`·`ssong_word_tracks` 의 조회 정책·권한 회수. 단어를 읽는 길은 SECURITY DEFINER 함수뿐)
- [x] 화면: 랭킹 탭 순위 줄에 [삭제] + 확인 팝업(`src/components/ConfirmDialog.tsx`), 친구 추가 칸에 상한 안내
- [x] 콘텐츠 3차: Lv5 여행 단어 18개·문장 10개 추가 (단어 618개, 문장 250개). 시드 `20261214000000_ssong_words_seed_4.sql`, `20261215000000_ssong_sentences_seed_2.sql`
- [x] 콘텐츠 검증 스크립트 `npm run validate:content` (`src/lib/content/validate.ts`, `npm test` 에도 포함)
- [ ] 목업 응답 기반 화면 확인(390px, 라이트·다크)
- [x] 화면 배포 확인 (2026-12-02 23:15 KST, 커밋 `#261202_12`, GitHub Actions build·deploy 모두 성공)
- [x] 마이그레이션 적용 → 읽기 확인 (2026-12-02 23:20 KST, 화면 먼저 배포 후 로컬 `db push` 로 `20261212000000`~`20261215000000` 4개 적용. 읽기 확인: 단어 618·트랙 연결 1076, 문장 250·트랙 연결 444, Lv5 여행 단어 25·문장 14, `ssong_words`·`ssong_word_tracks` 정책 0개·RLS 켜짐·anon/authenticated 권한 없음(실제 역할로 조회 시도 → 42501), `ssong_friend_limit`(30) 내부 전용·`ssong_remove_friend` authenticated 전용, 친구 행 0·XP 12행 610XP 불변, 토이 객체 23개 md5 불변, 이력 16건)
- [ ] 실기기 확인(삭제 확인 팝업의 터치 영역·Esc·막 누르기, 상한 안내)
- [ ] 두 계정 친구 흐름 통합 확인(코드로 추가 → 랭킹 표시 → 삭제 → 재추가, 상한 안내). 지금까지는 PGlite DB 테스트로만 확인

### M5-B. 내 정보: 닉네임 변경 + 아바타
- [x] 마이그레이션 SQL 작성 (`20261216000000_ssong_profile_identity.sql`: `ssong_profiles` 에 `nickname_changed_at`·`avatar_key` 추가, 닉네임 규칙 함수 3개(단일 출처)·아바타 목록 함수 신규, `ssong_change_nickname`(7일 1회)·`ssong_set_avatar` 신규, `ssong_register`·`ssong_weekly_ranking` 교체) — PGlite DB 테스트(`supabase/tests/profile.db.test.ts`, 24개)
- [x] 아바타 12종 SVG (`src/components/Avatar.tsx`, 색 4 x 모양 3). 색은 디자인 토큰 혼합만, 크기 3단계, 아바타마다 `aria-label` — 렌더 테스트(`Avatar.test.tsx`)
- [x] 라이트·다크 대비 확인: CSS 값을 읽어 두 테마 x 4색 전부에서 선:바탕·윤곽선:배경 >= 3:1 (`src/styles/tokens.contrast.test.ts`)
- [x] 화면: 내 정보 상단 아바타+닉네임, 닉네임 변경(규칙 안내·쿨다운 날짜 안내·버튼 비활성), 아바타 12칸 격자(체크 표시·64px 칸), 홈 인사 영역·랭킹 줄(내 줄 포함) 아바타
- [ ] 목업 응답 기반 화면 확인(390px, 라이트·다크)
- [x] 마이그레이션 적용 → 읽기 확인 (2026-12-03, **마이그레이션 먼저 → 화면 배포** 순서. 새 화면이 `avatar_key`·`nickname_changed_at` 열을 읽으므로 역순은 안 된다. 로컬 `db push` 로 `20261216000000` 적용. 읽기 확인: 열 2개 추가(`avatar_key` not null default 'a01', `nickname_changed_at` null 허용), CHECK 제약이 `ssong_avatar_keys()` 참조, 기존 프로필 2명 모두 `avatar_key='a01'`·`nickname_changed_at` null, 닉네임 불변, 신규 함수 6개 중 `ssong_change_nickname`·`ssong_set_avatar` 만 authenticated·규칙 함수 4개는 실행 권한 없음, 교체 함수 권한 동일, `authenticated` 의 `ssong_profiles` UPDATE 권한 없음, 함수 40개·authenticated 15개·anon 0개, 친구 0·XP 12행 610XP·단어 618·문장 250 불변, 토이 객체 23개 md5 불변, 이력 17건)
- [x] 화면 배포 확인 (커밋 `b059ec0`, GitHub Actions build·deploy 성공 2026-12-03 00:04 KST. 2026-12-03 배포 사이트 `/me/` 200·번들에 `ssong_set_avatar`·`ssong_change_nickname` 확인)
- [ ] 실기기 확인(아바타 격자 터치 영역, 닉네임 입력기, 쿨다운 안내)

## M6. 문장 만들기
### M6-A. 단어 순서 맞추기
- [x] 마이그레이션 SQL 작성 (`20261217000000_ssong_sentence_build.sql`: 세션·문항 결과 테이블, XP 기록 확장(build_session_id, kind 'build'·'build_bonus'), 조각 나누기·섞기·시작·답변·마감 함수, 출석·대시보드 교체) — PGlite DB 테스트(`supabase/tests/sentenceBuild.db.test.ts`)
- [x] 조각 조립·응답 해석 순수 함수와 단위 테스트(`src/lib/build/session.ts`)
- [x] 화면: 학습 탭 카드 3개, `/learn/build/` 세션(뜻 → 조각 조립 → 확인(서버 판정) → 정답·번역·듣기 → 다음, 이어하기·만료·오류 안내), 결과(정답 수·XP·상한 안내·문장별 결과)
- [ ] 목업 응답 기반 화면 확인(390px, 라이트·다크)
- [x] 마이그레이션 적용 → 읽기 확인 (2026-12-03, 응답 모양이 바뀌는 기존 RPC가 없어 적용 먼저 → 화면 배포 순서. 로컬 `db push`로 `20261217000000` 적용: 새 테이블 2개 RLS, 정책은 결과 테이블 본인 조회 1개, 새 RPC 3개 authenticated만·내부 함수 7개 실행 권한 없음, ssong_ 함수 40→50·authenticated 실행 15→18, 기존 함수 권한 불변, XP 기록 12행·610XP·단어 618·문장 250 불변, 토이 객체 불변)
- [x] 화면 배포 확인 (커밋 `a72be39`, GitHub Actions build·deploy 성공 2026-12-03 17:14 KST. 배포 사이트 `/learn/build/` 200·제목 "문장 만들기 · 쏭스피킹"·번들에 `ssong_start_build` 확인)
- [ ] 실기기 확인(갤럭시 크롬, 아이폰 사파리·홈 화면 설치, 카카오톡 인앱: 듣기 버튼 비활성 상태로 끝까지 진행)

## M7. 랭킹 확장
### M7-A. 전체 랭킹 + 랭킹 공개 설정
- [x] 마이그레이션 SQL 작성 (`20261218000000_ssong_global_ranking.sql`: `ssong_profiles.ranking_public` 열 추가(기본 true), 주간 합산·정렬 공용 함수 `ssong_weekly_rank_rows` 신규, `ssong_global_ranking`·`ssong_global_ranking_size` 신규, RPC `ssong_get_global_ranking`·`ssong_get_ranking_public`·`ssong_set_ranking_public` 신규, `ssong_weekly_ranking` 교체(규칙 위임만)) — PGlite DB 테스트(`supabase/tests/globalRanking.db.test.ts`, 26개: 공개 필터, 상위 50(대상 64명), 50위 밖 내 순위, 비공개인 나, 비공개가 타인 순위에 영향 없음, XP 0 제외, 주 경계, 응답에 user_id 없음, 동점 규칙이 친구 랭킹과 동일, 본인 행만 변경, 권한)
- [x] 응답 해석·화면 판단 순수 함수와 단위 테스트 (`src/lib/gamification/gamification.ts` 의 `parseGlobalRanking`·`globalRankingView`·`parseRankingPublic`, `globalRanking.test.ts` 14개)
- [x] 화면: 랭킹 탭 [친구 / 전체] 전환(기본 친구, 선택 상태는 바탕·굵기·밑줄로 구분), 전체 탭(순위·아바타·닉네임·연속 출석·주간 XP, 내 줄 강조 + "나" 표시, 50위 밖이면 구분선 뒤에 내 줄, XP 없음·빈 목록·비공개 안내 + [공개하기], 로딩·오류·재시도), 내 정보에 공개 스위치(`RankingPublicCard`)
- [x] 친구 탭은 그대로(친구 추가·삭제는 친구 탭에만 둔다. 전체 탭에는 없다)
- [ ] 목업 응답 기반 화면 확인(390px, 라이트·다크)
- [x] 화면 배포 확인 (커밋 `dbf9b5b`, GitHub Actions 실행 47124368179 build·deploy 성공 2026-12-03. 배포 사이트 `/ranking/` 200 · 번들 `_next/static/chunks/0wmlocoyjyomq.js` 에 `ssong_get_global_ranking` 포함 확인)
- [x] 마이그레이션 적용 → 읽기 확인 (2026-12-03, **화면 먼저 배포 → 마이그레이션 나중** 순서로 적용. 새 화면은 새 RPC 가 없는 동안 전체 탭에만 오류 안내를 띄우고 친구 탭·앱 나머지는 그대로 동작하며, 프로필 전역 조회에 새 열을 넣지 않았다(D-064). 로컬 `db push` 로 `20261218000000` 적용(드라이런에서 대상 1건만 확인). 읽기 확인: `ranking_public` boolean not null default true·기존 2명 모두 true, 새 RPC 3개 authenticated 전용·anon 42501, 내부 함수 3개는 authenticated 도 42501, `ssong_weekly_ranking`·`ssong_get_weekly_ranking` 권한 불변, `ssong_` 함수 50→56·authenticated 18→21·anon 0, 프로필 2명·XP 12행 610XP·친구 0·단어 618·문장 250 불변, `ssong_profiles` 는 authenticated SELECT 만(UPDATE/INSERT 없음)·정책 1개 불변, 토이 객체 10개 md5 불변, 이력 19건. 조회는 `begin transaction read only` 안에서 하고 쓰기 시도가 25006 으로 거부되는 것까지 확인)
- [ ] 실기기 확인(전환 버튼 터치 영역, 긴 목록 스크롤, 공개 스위치)
- [ ] 두 계정 이상으로 전체 랭킹 통합 확인(공개/비공개 전환이 상대 화면에 반영되는지). 지금까지는 PGlite DB 테스트로만 확인

## M8. 콘텐츠 확대
### M8-A. 단어 +300 / 문장 +120 (2026-12-04)
- [x] 단어 300개 추가: 레벨당 50개 (단어 618 → 918, Lv0~4 각 150, Lv5 168). 전역에서 `key`·`word`·`meaning` 중복 없음
- [x] 문장 120개 추가: 레벨당 20개 (문장 250 → 370, Lv0~4 각 60 / 번호 41~60, Lv5 70 / 번호 51~70)
- [x] 신규 항목은 엄격 규칙으로 작성(D-066): 예문에 단어 **원형 그대로**, 고유명사·숫자·축약형·아포스트로피·하이픈 없음, 뜻은 한글과 공백만, 문장 낱말 수는 레벨이 오를수록 길게(신규 평균 Lv0 4.8 → Lv5 10.9)
- [x] 트랙 분포(신규 기준): Lv0~1 은 daily + 선택적 travel 만. 2026-12-04 재점검으로 어울리지 않는 태그 23건(단어 18 + 문장 5)을 뺀 뒤 Lv2~5 신규 200개 중 travel 37(18.5%)·business 45(22.5%)·exam 41(20.5%)
- [x] 자체 점검 + `npm run validate:content` 통과 (단어 918·문장 370). 검증기가 느슨하게 허용하는 부분(R-27)은 별도 엄격 검사 스크립트로 따로 확인
- [x] 시드 마이그레이션 생성: `20261219000000_ssong_words_seed_5.sql`(2449줄), `20261220000000_ssong_sentences_seed_3.sql`(1018줄). 두 번 생성해 바이트 단위로 같음을 확인
- [x] 뜻·번역 다듬기(2026-12-04): guide 안내인 → 안내원, celebrate 기념하다 → 축하하다(예문 번역 함께), retain 보유하다 → 계속 유지하다(요청값 "유지하다" 는 Lv3 maintain 과 겹쳐서 대체), Lv5 remnant 문장 번역 "작은 남은 흔적만" → "작은 흔적만"
- [x] 미사용 함수 삭제 마이그레이션 `20261221000000_ssong_drop_unused_quiz.sql`(5줄) + 테스트 참조 정리(아래)
- [x] fallback 커버리지 복원: 말하기·문장 만들기 테스트에 business Lv1(트랙 문장 0개) 사용자를 더해 "전부 daily 로 채운다" 분기를 실제로 확인
- [x] 마이그레이션 3건 적용 → 읽기 확인 (2026-12-04, 화면·응답 형식 변경이 없어 R-22 배포 순서 제약 없음. 드라이런에서 대상 3건만 확인 후 `db push`. 읽기 확인: 단어 918·트랙 1510, 문장 370·트랙 629, 빈칸 가능 879/918, `ssong_` 함수 56→55(빠진 것은 `ssong_build_quiz` 하나·추가 0)·authenticated 21·anon 0, `ssong_build_typed_quiz` 존재, 기존 618단어·250문장 내용 md5 불변, 프로필 3·친구 0·XP 16행 850XP 불변, 토이 객체 md5 4범주(테이블·컬럼·정책·함수) 모두 불변, 이력 22건. 수정 반영 확인: guide=안내원, celebrate=축하하다, retain=계속 유지하다, `sen-en-5-54` 번역 "작은 흔적만". 조회는 `begin transaction read only` 안에서 하고 쓰기 시도가 25006 으로 거부되는 것까지 확인)
- [x] 예문 빈칸 가능 개수 DB 재확인 (2026-12-04 적용 후 조회: 918개 중 **879개** — JSON 계산값과 일치)
- [ ] 레벨 정확도 검수 방법 확정 (미완)
- `ssong_build_quiz` 삭제(D-067): 테스트 참조 4곳을 정리하고 `20261221000000_ssong_drop_unused_quiz.sql` 로 **2026-12-04 삭제했다**.
  - `quizTypes.db.test.ts`: "이전 형식(type 없는) 세션" 을 `ssong_build_typed_quiz` 로 만든 뒤 `type`·`sentence` 키를 떼어 만든다(검증 의도 그대로).
  - `friends.db.test.ts`·`review.db.test.ts`·`sentenceBuild.db.test.ts`: 권한·속성 점검 목록에서 뺐다.
  - 삭제 확인: `friends.db.test.ts` 가 함수 0개(`to_regprocedure` null)·대체 함수 존재·`ssong_start_session` 정상 동작을, `sentenceBuild.db.test.ts` 가 함수 부재를 확인한다.

## M9. 문장 학습 강화
### M9-A. 문장 퀴즈 2종 + 문장 복습(SRS) + 복습 탭 단어/문장 전환 (2026-12-04)
- [x] 마이그레이션 SQL 작성 (`20261222000000_ssong_sentence_quiz.sql`: 테이블 `ssong_squiz_sessions`·`ssong_squiz_results`·`ssong_user_sentences` 신규(RLS 켜고 정책 없음·권한 회수), `ssong_xp_events` 에 `squiz_session_id`·kind `squiz`/`squiz_bonus` 추가, RPC `ssong_start_sentence_quiz`·`ssong_start_sentence_review`·`ssong_answer_sentence_quiz`·`ssong_finish_sentence_quiz` 신규, 내부 함수 7개 신규, `ssong_streak`·`ssong_get_dashboard` 교체(필드 추가만))
- [x] PGlite DB 테스트 `supabase/tests/sentenceQuiz.db.test.ts` 36개 (M9-B-1 에서 트랙 보충 테스트를 고쳐 **37개**가 되었다): 정답 노출 시점(시작 응답 키 집합, 답한 뒤에만), 문항당 1회 응답, 12시간 만료, 상한 300·보너스 먼저(180+120 / 181 / 299 / 어제 / 다른 버킷과 독립), 보기 중복 없음(시드 370문장 전부 빈칸 규칙 검사), 트랙 부족 시 daily 보충(0개·일부), 미시도 우선, 복습 대상·순서·상자 이동, 복습 XP 합산, 출석·대시보드, 권한(anon 불가, 테이블 직접 조회 불가, SECURITY DEFINER·search_path), 복습 기록 분리(단어 기록 불변), XP 기록 제약
- [x] 응답 해석·화면 도우미 순수 함수와 단위 테스트 (`src/lib/sentenceQuiz/session.ts` + 테스트 12개, 대시보드 `review_due_sentences`·홈 이동 경로 테스트 2개)
- [x] 화면: 학습 탭 "문장 퀴즈" 카드 → `/learn/sentence-quiz/`, 복습 탭 [단어 \| 문장] 전환 → `/review/sentences/`, 문항(뜻 고르기: 영어 문장 → 한국어 뜻 / 빈칸: 빈칸 문장 + 한국어 뜻 → 단어), 보기를 누르면 서버 판정 → 정답·오답 색 + 체크/X 아이콘 + 효과음(환경설정 따름), 결과(정답 수, XP, 상한 안내, 틀린 문장 뜻과 함께 복기), 홈 복습 카드 단어 + 문장 합산
- [x] 기존 DB 테스트 1곳 조정: `sentenceBuild.db.test.ts` 의 대시보드 키 집합 비교에서 M9-A 가 더한 `review_due_sentences` 만 빼고 비교(필드 추가만 했음을 그대로 확인)
- [ ] 목업 응답 기반 화면 확인(390px, 라이트·다크)
- [x] 마이그레이션 적용 → 읽기 확인 (2026-12-04, R-22: 새 화면이 새 RPC 를 부르므로 **마이그레이션 먼저 → 화면 배포 나중**. 드라이런 대상 1건만 확인 후 `db push`. 이력 22 → **23**(마지막 20261222000000), `ssong_` 함수 55 → **66**(추가 11개뿐·삭제 0, 전부 `search_path = ''`), authenticated 실행 21 → **25**(새 RPC 4개)·anon 0, 새 내부 함수 7개 실행 권한 없음, 새 RPC 4개 SECURITY DEFINER. 테이블 18 → **21** 전부 RLS, 새 테이블 3개 정책 0·anon/authenticated 권한 없음·행 0. `ssong_xp_events` 16행·850XP·kind별(correct 8, set_bonus 8) 불변, `squiz_session_id` 열과 새 제약 2개(`squiz_kind_check`, `squiz_session_kind_key`)·교체 제약 2개 존재. 프로필 3·친구 0·단어 918·word_tracks 1510·문장 370·sentence_tracks 629, 먼저 들어간 618단어·250문장 내용 md5 불변. 토이 객체 md5 4범주(테이블·컬럼·정책·함수) 불변. 사용자 3명의 `ssong_get_dashboard` 응답을 적용 전후로 비교해 차이는 `review_due_sentences`(모두 0) 추가뿐(연속 출석·오늘 출석 그대로). 조회는 `begin transaction read only` 안에서 하고 쓰기 시도가 25006 으로 거부되는 것까지 확인.)
- [x] 화면 배포 확인 (커밋 `53f3058`, GitHub Actions 실행 47291949633 build·deploy 성공 2026-12-04. 배포 사이트 `/learn/sentence-quiz/`(제목 "문장 퀴즈 · 쏭스피킹")·`/review/sentences/`(제목 "문장 복습 · 쏭스피킹")·`/review/` 모두 200, 번들 `_next/static/chunks/2jv3owls8pxia.js` 에 `ssong_start_sentence_quiz`·`ssong_start_sentence_review`·`ssong_answer_sentence_quiz`·`ssong_finish_sentence_quiz` 4개 포함 확인)
- [ ] 실기기 확인(카카오톡 인앱에서 소리 없이 끝까지, 보기 버튼 터치 영역, 긴 번역 보기 줄바꿈)

## M9-B-1 문장 콘텐츠 3차 확대 (레벨당 100개, 2026-12-04)
- [x] 문장 230개 추가: Lv0~4 각 40개(번호 61~100), Lv5 30개(번호 71~100) → 문장 370 → **600**(레벨별 각 100). 기존 370개는 내용·순서 그대로(git 비교로 확인)
- [x] 레벨당 100개가 되며 `key` 가 세 자리까지 늘어남(`sen-en-0-100`) → `src/lib/content/validate.ts` 의 key 규칙을 두~세 자리로 넓히고(`\d\d|[1-9]\d\d`), 번호를 마지막 `-` 뒤에서 읽도록 고치고, `MIN_SENTENCES_PER_LEVEL` 40 → 100 (D-073)
- [x] 길이 분포를 레벨별 기존 분포에 맞춤(평균 낱말 수 Lv0 4.0 / Lv1 5.1 / Lv2 6.4 / Lv3 7.9 / Lv4 9.0 / Lv5 10.3 — 기존 4.0 / 5.1 / 6.4 / 7.9 / 8.9 / 10.3)
- [x] 트랙 분포(전체 100개 기준): travel Lv0 21·Lv1 24·Lv2 24·Lv3 21·Lv4 21·Lv5 21(21~24%), business Lv2~5 20·24·24·21, exam Lv2~5 **17**·26·27·25 → **Lv2~5 모두 12개 이상**(세트 10개를 daily 보충 없이 채울 수 있음). Lv0~1 은 business·exam 0
- [x] 시험형 태그 재점검(보완, 2026-12-05): `sen-en-2-63`(공책에 답 쓰기)·`sen-en-2-64`(숙제)·`sen-en-2-70`(예시를 주셨어요) 3건은 공부 일반일 뿐 시험형 문항·지문 맥락이 아니라 `exam` 을 뺐다(M8-A 에서 homework·notebook 단어의 exam 을 뺀 기준과 같음, D-068). Lv2 exam 20 → **17** 로 12개 기준은 그대로 충족. `daily` 는 유지
- [x] 문장 빈칸 퀴즈 호환: 신규 230개 **전부**(100%) 빈칸 문항을 만들 수 있다(PGlite 에 전 마이그레이션 적용 후 `ssong_squiz_blank` 로 확인). 전체는 600개 중 593개(98.8%)
- [x] 자체 검수 후 수정 12건(영어 2건·번역 12건): 어색한 한국어와 영어 표현을 고쳤다(아래 "검수 수정" 참고)
- [x] `npm run validate:content` 통과 (단어 918·문장 600), 전역에서 `key`·`sentence`·`translation` 중복 0건
- [x] 시드 마이그레이션 생성 `20261223000000_ssong_sentences_seed_4.sql` (문장 600 upsert, 트랙 연결 916 insert-only). 두 번 생성해 바이트 단위 동일 확인. 기존 370행은 `20261220000000` 과 완전히 같아 upsert 가 아무것도 바꾸지 않는다
- [x] 테스트: 고정 개수를 콘텐츠 기준 계산식으로 바꿨다 — `validate.test.ts` 는 `MIN_SENTENCES_PER_LEVEL` 로 목록을 만들고 세 자리 key 검사를 더했다. `sentenceQuiz.db.test.ts` 는 "트랙 문장이 세트보다 적다" 는 상황이 **실제 콘텐츠에 더는 없으므로**(Lv2~5 모두 12개 이상) 테스트 문장을 그 트랙에 넣어 상황을 만들고 끝나면 지우도록 바꿨다(사용자 `G` 추가). exam Lv2 테스트는 "트랙 안에서만 낸다" 로 바뀌었다
- [x] `npm run lint` / `typecheck` / `test`(544) / `test:db`(272) / `build` 통과
- [x] 마이그레이션 적용 → 읽기 확인 (2026-12-05, R-22 배포 순서 제약 없음 — 새 열·새 함수·응답 모양 변경이 없다. 적용 직전 시드 SHA-256(LF) 재계산해 `92f68331…` 일치 확인, 드라이런 대상 1건만 확인 후 `db push --yes`. 이력 23 → **24**(마지막 20261223000000), 문장 370 → **600**(레벨별 각 100), `sentence_tracks` 629 → **916**(daily 600·travel 132·business 89·exam 95), 신규 230개 키 전부 존재·빠진 키 0·세 자리 키 6개. 빈칸 가능 문장 **593/600**(98.8%)를 DB 에서 `ssong_squiz_blank` 로 직접 측정 — 신규 230개는 230/230, JSON·PGlite 예측값과 일치. 불변 확인: 단어 918·word_tracks 1510, `ssong_` 함수 66(authenticated 25·anon 0), 테이블 21 전부 RLS, 기존 370문장 내용 md5 `b716acd2…`·id 목록 md5 `60594dd3…`·처음 250문장 `019342d4…`·처음 618단어 `5ad69fad…`, 토이 4범주 md5 불변, 프로필 3·친구 0·XP 16행 850XP·문장 퀴즈 기록 0 모두 적용 직전과 동일. 조회는 `begin transaction read only` 안에서 하고 쓰기 시도가 `25006` 으로 거부되는 것까지 확인)
- [x] 적용 전 토이 테이블 md5 계산식 혼동 바로잡음: 문서의 `relname||relkind||relrowsecurity` 는 **구분자 없이 이어 붙이는 것**인데 처음에 파이프를 넣어 계산해 값이 달랐다. 문서 계산식 그대로 계산하니 기준값 `e8a41246…` 과 일치했고(토이 객체 8개 그대로), 혼동이 없게 `docs/02-architecture.md` 의 계산식 설명에 "세 값 사이에 구분자를 넣지 않는다" 를 명시했다

### 검수 수정 (스스로 점검해 고친 항목)
| 키 | 고친 것 | 이유 |
|---|---|---|
| `sen-en-1-98` | 영어 `works` → `studies`, 번역 `일해요` → `공부해요` | 학생 주어에 "일해요" 가 어색 |
| `sen-en-2-89` | 영어 `The early train arrives in a moment.` → `The train arrives early this morning.`, 번역도 함께 | "이른 기차" 가 어색한 한국어 |
| `sen-en-3-67` | `수입을 벌어요` → `수입을 올려요` | "수입을 벌다" 는 겹말 |
| `sen-en-3-84` | 영어 `on the night before` → `early the night before` | `on the night before` 가 덜 자연스러운 영어 |
| `sen-en-3-89` | `단순한 매일의 놀이를` → `날마다 하는 단순한 놀이를` | 관형어 겹침으로 읽기 어려움 |
| `sen-en-3-90` | `반의 모두를` → `반 아이들 모두를` | 어색한 조사 연결 |
| `sen-en-4-81` | `빠르게 상해요` → `빠르게 망가져요` | "상하다" 는 음식에 쓰는 말 |
| `sen-en-4-98` | `유용한 것을 보태요` → `유용한 것을 기여해요` | contribute 의 자연스러운 대응 |
| `sen-en-5-74` | `거의 독점을 쥐고 있어요` → `이 지역을 거의 독점하고 있어요` | "독점을 쥐다" 가 어색 |
| `sen-en-5-86` | `너무 짧게 피기` → `아주 짧게 피기` | 긍정 문맥에 "너무" 가 부자연스러움 |

### 보완 검수 (2026-12-05)
| 키 | 고친 것 | 이유 |
|---|---|---|
| `sen-en-2-63`·`sen-en-2-64`·`sen-en-2-70` | `exam` 태그 제거(`daily` 유지) | 공부 일반일 뿐 시험형 문항·지문 맥락이 아님 (D-068 과 같은 기준). Lv2 exam 20 → 17 |
| `sen-en-4-66` | `이해 관계자` → `이해관계자` | 복합어 붙여쓰기 |
| `sen-en-4-76` | `도서관은 안에서 음식과 음료를 제한해요.` → `도서관 안에서는 음식과 음료를 제한해요.` | 주어·부사구가 엉켜 읽히던 문장 |
| `sen-en-3-96` | `어린 아이들` → `어린아이들` | `어린아이` 는 한 낱말 |
| `sen-en-4-64` | `위층 조용한 휴게실` → `위층의 조용한 휴게실` | 관형어 두 개가 조사 없이 붙어 어색 |
| `sen-en-4-98` | `유용한 것을 기여해요` → `도움이 되는 것을 보태요` | 앞 보고에서 `보태요` → `기여해요` 로 바꿨는데 `기여하다` 는 `~에 기여하다` 가 표준이라 목적어와 어긋났다. 되돌려 고침 |
| `sen-en-5-82` | `구도시` → `구시가지` | `구도시` 는 표준어가 아니고 기존 콘텐츠가 `구시가지` 로 통일되어 있다(`sen-en-4-05`·`4-07`·`5-51`) |

### 문장 키 세 자리 영향 확인 (2026-12-05)
- (a) **형식 제약 없음**: `ssong_sentences.content_key` 는 `text not null unique` 뿐이고 CHECK·정규식·LIKE 제약이 없다(`20261210000000`). 시드도 `on conflict (content_key)` 와 등치 조인에만 쓴다. 앱 코드(`src/`)는 `content_key` 를 다루지 않고 RPC 응답에도 넣지 않는다 → 세 자리 키를 그대로 받는다.
- (b) **정렬 의존 없음**: 마이그레이션 전체에 `content_key` 기준 `order by`·대소 비교가 없다. 문장 선정은 `random()`·`ord`·`created_at`·`box`/`due_at` 로만 정렬한다. DB 테스트 두 곳이 `order by content_key limit N` 을 쓰는데(`sentenceQuiz.db.test.ts` 복습 순서, `speaking.db.test.ts` 불변 비교) 둘 다 "아무 N개"·"적용 전후 같은 목록"만 필요해서 문자열 정렬로도 그대로 성립한다(테스트 통과로 확인).
- (c) **md5 검증식 영향 없음**: 기존 250문장·370문장 md5 는 `created_at, content_key` 순 **처음 N행**을 뽑는다. 세 자리 키는 모두 `20261223000000` 으로 들어가 `created_at` 이 더 늦으므로 그 창에 들어갈 수 없고, 창 안의 키는 전부 두 자리여서 상대 순서도 그대로다(seed_3 의 370개 중 세 자리 키 0개로 확인).
- 참고(문제 아님): 문자열 정렬에서는 `sen-en-0-100` 이 `sen-en-0-10` 과 `sen-en-0-11` 사이(11번째)에 온다. md5 는 결정적 순서만 필요하므로 상관없지만, 앞으로 `content_key` 정렬 결과를 번호 순으로 기대하는 쿼리를 새로 쓰면 안 된다.

### 판단이 애매해 그대로 둔 항목
- `sen-en-2-96` "Do not forget to leave a small tip."(팁 남기기) — 여행에서도 쓰지만 동네 식당에서도 쓰는 말이라 `travel` 을 붙이지 않고 `daily` 로만 두었다
- `sen-en-0-75` "I need a fork."·`sen-en-0-91` "Please give me some soap." — 식당·숙소에서 쓰는 요청이라 `travel` 을 붙였다(Lv0 의 다른 요청 문장과 같은 기준)
- `sen-en-3-73` "The price depends on the season." — 숙박비를 떠올릴 수 있으나 일반적인 문장이라 `daily` 로만 두었다

## M9-B-2 홈 "오늘의 학습" 체크리스트 (2026-12-05)
- [x] 마이그레이션 SQL 작성 `20261224000000_ssong_today_progress.sql` (읽기 전용 RPC `ssong_get_today_progress()` **추가만**: 새 테이블·새 열 없음, 기존 함수 교체 없음, 쓰기 문장 없음. SECURITY DEFINER · `stable` · `search_path=''` · authenticated 만 실행(anon·PUBLIC 회수) · 응답에 user_id 없음). 줄 수 139, SHA-256(LF) `f863549105f6e3ba6a488fe25aad759d85c0c8064bb68cf752d267add7fcc3ab`
- [x] 완료 판정 4항목(모두 서버가 KST 그날 0시 이후로 판정, D-075): `review`(복습 대상 0개 **또는** 오늘 복습 세트 마감 — 단어 `ssong_study_sessions.kind='review'`, 문장 `ssong_squiz_sessions.kind='review'`), `new_words`(`ssong_study_sessions.kind='new'`), `sentence_quiz`(`ssong_squiz_sessions.kind='quiz'`), `speak_build`(`ssong_speaking_sessions` **또는** `ssong_build_sessions`, `status='submitted'`)
- [x] 문장 퀴즈와 문장 복습의 구분: 기존 구조에 이미 구분 수단이 있었다 — 둘은 같은 테이블 `ssong_squiz_sessions` 를 쓰고 `kind`(`quiz`/`review`) 로 나뉜다(M9-A `20261222000000`). 새 열·새 테이블이 필요하지 않았다
- [x] 복습 대기 수는 `ssong_get_dashboard` 의 `review_due`·`review_due_sentences` 와 **같은 계산식**(현재 배우는 언어만). 틀린 항목이 바로 다시 나와 세트를 마친 뒤에도 대상이 남을 수 있으므로 "오늘 마감" 조건이 함께 필요하다
- [x] PGlite DB 테스트 `supabase/tests/todayProgress.db.test.ts` **32개**: 응답 키 집합(user_id 없음)·항목 순서·KST 오늘 날짜, 항목별 완료 판정, 복습 대상 0개 자동 완료, 오늘 복습 마감 후 대상이 남아도 완료, 문장 복습과 문장 퀴즈 구분, 말하기·문장 만들기 중 하나만 해도 완료, 시작만 한 세트는 미완료, 다른 언어 설정에서 대기 수 0, KST 자정 경계(어제 23:59:59 미포함 / 오늘 00:00:00 포함), 다른 사용자 기록 미반영, 설정 없는 사용자, anon·PUBLIC 실행 불가, SECURITY DEFINER·`search_path=''`·`stable`, 호출 후 모든 `ssong_` 테이블 행 수 불변, 읽기 전용 트랜잭션에서 동작(같은 트랜잭션의 쓰기는 거부), `ssong_get_dashboard` 불변. 실제 RPC 흐름(`ssong_start_session`+`ssong_submit_answers`, `ssong_start_sentence_quiz`+`ssong_finish_sentence_quiz`, `ssong_start_build`+`ssong_finish_build`)으로도 완료되는지 확인
- [x] 응답 해석·화면 도우미 순수 함수 `src/lib/today/today.ts` + 단위 테스트 **13개**(항목 순서·개수·키 검증, 집계와 항목이 어긋나면 거부, 상태 코드, [이어서 하기] 목적지, 진행률)
- [x] 화면: 홈 상단 "오늘의 학습" 카드 `src/features/today/TodayChecklistCard.tsx` + 렌더 테스트 **8개**(읽는 중·실패면 카드 숨김, 진행률·4줄, 완료/아직 글자와 체크 아이콘, [이어서 하기] 목적지, 모두 완료 시 축하 문구·버튼 숨김·XP 문구 없음, 복습 줄 문구 3가지, Lv0 안내)
- [x] 기존 홈 카드는 지우지 않았다. 다만 같은 화면에 "오늘의 학습" 제목이 둘이 되지 않게 기존 `TodayCard` 의 홈 제목만 **"단어 학습"** 으로 바꿨다(학습 탭에서 이미 쓰던 이름, `title` prop 하나만 전달). 복습 카드·연속 출석·현황·잔디는 그대로
- [x] 실패 안전: RPC 가 실패하거나 아직 DB 에 없으면 그 카드만 숨고 홈의 다른 카드는 그대로 뜬다(응답 모양이 다를 때도 `parseTodayProgress` 가 null → 카드 숨김). 소리에 의존하지 않아 카카오톡 인앱에서도 동작한다
- [x] 디자인 토큰만 사용(새 hex 없음, 연두색 없음): 완료 줄 배경 `--color-track`, 체크 표시 `--color-brand` + `--color-on-brand`, 테두리 `--color-border`. 줄 높이는 `--tap-size`(44px) 이상
- [x] `npm run lint` / `typecheck` / `test`(597) / `test:db`(304) / `build` / `validate:content`(단어 918·문장 600) 통과
- [x] 마이그레이션 적용 → 읽기 확인 (2026-12-05, R-22 권고대로 **마이그레이션 먼저 → 화면 배포 나중**. 적용 직전 줄 수 139·SHA-256(LF) `f8635491…` 재계산해 일치 확인, 드라이런 대상 1건만 확인 후 `db push --yes`. 이력 24 → **25**(마지막 20261224000000), `ssong_` 함수 66 → **67**(authenticated 25 → **26**, anon 0 그대로). 새 서명을 뺀 서명 목록 md5 가 적용 전 값 `ca8ff891…` 과 같아 **추가 1개·삭제 0개·기존 서명 불변** 확인. 새 함수 `prosecdef=true`·`proconfig={search_path=""}`·`provolatile=s`, EXECUTE 는 authenticated 만(anon 역할 호출은 `42501 permission denied`). 불변: 테이블 21개 전부 RLS·**모든 테이블 행 수 동일**, 콘텐츠 md5 5개·토이 4범주 md5·사용자 활동 수치(XP 16행 850XP) 전부 동일. 사용자 3명에게 JWT 클레임만 설정해 호출 → 응답 구조와 `done` 을 세션 테이블 직접 집계와 교차 확인(3명 일치: 0/4·대기 60, 0/4·대기 10, 1/4·대기 0). 조회는 `begin transaction read only` 안에서 하고 쓰기 시도가 `25006` 으로 거부되는 것까지 확인)
- [x] 화면 배포 확인 (커밋 `271ebfd`, GitHub Actions 실행 47506186779 build·deploy 모두 성공 2026-12-05. 배포 사이트 `/`·`/home/`·`/learn/`·`/review/` 모두 200(홈 제목 "홈 · 쏭스피킹"), 번들 `_next/static/chunks/1jpo_k2rrqh8k.js` 에 `ssong_get_today_progress` 포함 확인)
- [ ] 목업 응답 기반 화면 확인(390px, 라이트·다크)
- [ ] 실기기 확인

### 검증 스냅샷 스크립트 (결정 대기 ① 승인분)
- [x] `pg` 를 정식 devDependency 로 올렸다(8.23.x). 앱 코드(`src/`)는 `pg` 를 가져오지 않으므로 번들·정적 export 와 무관하고, CI(`deploy.yml`)도 이 스크립트를 실행하지 않는다
- [x] `scripts/db-snapshot.mjs` + `npm run db:snapshot`(`-- --json` 으로 JSON 출력): `DATABASE_URL` 은 환경변수에서만 읽고 화면·JSON·오류 메시지 어디에도 출력하지 않는다. 모든 조회는 `begin transaction read only` 안에서 하고 끝나면 `rollback` 한다(쓰기 문장 없음)
- [x] 출력 표: 마이그레이션 이력 건수·마지막 번호 / `ssong_` 테이블별 행 수와 RLS(+ RLS 켜진 테이블 수) / `ssong_` 함수 수와 authenticated·anon 실행 가능 수·서명 목록 md5 / 토이 객체 4범주 개수·md5 / 콘텐츠 수와 내용 md5(처음 618단어·250문장·370문장·전체 600문장·370문장 id 목록) / 사용자 활동(프로필·설정·친구·XP 건수와 합계·kind별·세션 4종·SRS 기록 2종)
- [x] 기준값 비교: `docs/02-architecture.md` 의 기준값을 스크립트 `BASELINE` 에 담아 표에 "=" / "다름" 으로 표시한다
- [x] SQL 검증: 마이그레이션 25건을 모두 적용한 PGlite DB 에서 11개 쿼리 전부를 읽기 전용 트랜잭션으로 실행했다. 콘텐츠 md5 **네 개가 모두 문서 기준값과 일치**했다(618단어 `5ad69fad…`, 250문장 `019342d4…`, 370문장 `b716acd2…`, 600문장 `ef0223fd…`) → 계산식 구현이 문서와 같다는 뜻이다. 같은 트랜잭션의 쓰기 시도가 거부되는 것도 확인
- [x] 실제 공유 DB 첫 실행(2026-12-05, M9-B-2 적용 전후로 각각): 문서 기준값 **9개가 모두 "=" 로 일치**했다 — 콘텐츠 md5 5개(618단어·250문장·370문장·600문장·370문장 id 목록)와 토이 4범주(테이블 8 `e8a41246…` · 컬럼 40 `24730e0f…` · 정책 22 `25f6a315…` · 함수 3 `e490566e…`). 값이 비어 있을 수 있는 열을 `concat()` 으로 이어 붙이는 방식(NULL = 빈 문자열)이 기존 기준값을 그대로 재현하므로 **기준값을 바꾸지 않았다**. 적용 전후 비교에서 달라진 값은 이력 건수·마지막 번호와 함수 수·서명 md5 뿐이었다

## M10. 쓰기 연습
### M10-A. 철자 쓰기 연습 모드 (2026-12-08, 적용됨)
- [x] 마이그레이션 SQL 작성 `20261225000000_ssong_spelling.sql` (줄 수 763, SHA-256(LF) `3d305d18…`): 새 테이블 2개(`ssong_spell_sessions`·`ssong_spell_results`, RLS·정책 없음·권한 회수), `ssong_xp_events` 확장(`spell_session_id`, kind `spell`·`spell_bonus`), 새 함수 11개(클라이언트용 3 + 내부 8), `ssong_streak`·`ssong_get_dashboard` 교체(인자·반환형·응답 키 동일)
- [x] 출제: 설정 언어·레벨·트랙, 배운 단어(상자 있음) 상자 낮은 순 → 안 배운 단어, 트랙이 모자라면 같은 레벨 daily 보충, 12시간 이어하기 (D-076)
- [x] 채점: 서버가 앞뒤 공백 제거 + 대소문자 무시 후 철자 정확히 일치. 입력한 글자는 저장하지 않음. 문항당 1회, 빈 입력은 저장 없이 invalid_input (D-076)
- [x] XP 정답 10·보너스 20·하루 300(별도 버킷, 보너스 먼저), 완료 마감은 출석·잔디에 포함, SRS 미반영 (D-077·D-078)
- [x] 화면: 학습 탭 "철자 쓰기" 카드, `/learn/spelling/` 세션(탭 숨김, 뜻 + 밑줄 칸 + 큰 입력칸, Enter 제출, 정답/오답 색 + 아이콘, 효과음 설정 따름, Lv0 안내), 결과 화면(정답 수·XP·상한 안내·틀린 단어 복기)
- [x] 테스트: DB `supabase/tests/spelling.db.test.ts` 38개, 단위 `src/lib/spelling/session.test.ts` 12개, 렌더 `src/features/spelling/SpellingSession.test.tsx` 3개. `todayProgress.db.test.ts` 의 "마지막 마이그레이션" 확인을 "직전 번호 바로 뒤" 확인으로 바꿈
- [x] `npm run lint` / `typecheck` / `test`(650) / `test:db`(342) / `build` / `validate:content` 통과
- [x] 마이그레이션 적용 → 읽기 확인 (2026-12-08, 총괄 승인 후. 드라이런 대상 1건 확인 → `db push --yes`. 이력 25 → **26**, `ssong_` 함수 67 → **78**(authenticated 26 → 29, anon 0, 추가 11·삭제 0·기존 서명 불변), 테이블 21 → **23** 전부 RLS(새 2개 정책 0·권한 없음·행 0). 콘텐츠 md5·토이 4범주 md5·기존 행 수·사용자 활동·XP 46행/2545XP 불변, 사용자 4명의 대시보드·연속 출석 값 전후 동일, 읽기 전용 트랜잭션 쓰기 `25006` 거부. 자세한 내용은 `docs/02-architecture.md`)
- [x] 화면 배포(R-22: 마이그레이션 먼저) → 배포 확인 (2026-12-08, 커밋 `0ecaf48`, Actions 48014868788 success)
- [ ] 실제 RPC 로 끝까지 확인(390px 라이트·다크), 실기기 확인(모바일 키보드 자동 대문자·자동 교정이 꺼지는지)

### M10-B. 업적 배지 28개 + 대표 배지 (2026-12-08, 구현 완료·적용됨)
- [x] 마이그레이션 `20261226000000_ssong_badges.sql` (639줄, SHA-256(LF) `4f4887e6…4688`) — **적용됨**(2026-12-08)
- [x] 배지 조건 서버 계산·동기화(멱등)·내 배지·대표 배지·NEW 해제 RPC, 랭킹 응답 `badge_key` 추가 (D-079~D-082)
- [x] 화면: 내 정보 "내 배지"(카테고리 격자·잠김 조건·진행도·NEW·대표 설정/해제), 결과 화면 7곳 "새 배지" 한 줄, 홈 4/4 동기화(세션당 1회), 친구·전체 랭킹 닉네임 옆 대표 배지 아이콘
- [x] 테스트: DB `badges.db.test.ts` 22개, 단위·렌더 `src/lib/badges/badges.test.ts`·`src/features/badges/badges.test.tsx`
- [x] `npm ci` 후 `npm run lint` / `typecheck` / `test`(698) / `test:db`(364) / `build` / `validate:content`(단어 918·문장 600) 통과. `tokens.contrast.test.ts` 가 `globals.css` 를 여러 줄로 비교하는데 Windows 작업 사본이 CRLF 라서 걸렸으므로, CSS 를 LF 로 맞춰 읽도록 고쳤다(검증 내용은 그대로)
- [x] 마이그레이션 적용 → 읽기 확인 (2026-12-08, 총괄 승인 후. 드라이런 대상 1건 확인 → `db push --yes`. 이력 26 → **27**, `ssong_` 함수 78 → **85**(authenticated 29 → 33, anon 0, 추가 7·삭제 0·기존 서명 불변 — 새 7개를 뺀 md5 가 적용 전 `a1d3387296be1e4b094de95fac975902` 와 같음), 테이블 23 → **25** 전부 RLS(새 2개 정책 0개·anon·authenticated 권한 없음·행 0). 새 함수 중 클라이언트용 4개는 `SECURITY DEFINER`·`search_path=""`·authenticated 만 실행, 내부용 3개는 anon·authenticated 모두 실행 불가. 콘텐츠 md5 5개·토이 4범주 md5·기존 행 수·사용자 활동·XP 58행/3240XP 불변, 사용자 4명의 대시보드·연속 출석 값 전후 동일, 친구·전체 랭킹은 `badge_key` 를 뺀 응답이 전후 동일(정렬·동점·내 순위·공개 규칙 같고 `user_id` 없음), 읽기 전용 트랜잭션 쓰기 `25006` 거부. 자세한 내용은 `docs/02-architecture.md`)
- [x] 화면 배포(R-22: 마이그레이션 먼저) → 배포 확인 (2026-12-08, 커밋 `ef9f050`, Actions 48061088075 success. /me/·/ranking/ 200, 배포 CSS 에 `badge-icon`·`--badge-hue`·`badge-c-*` 4색, 배포 번들에 배지 RPC 4개와 랭킹 `badge_key` 확인)
- [ ] 실제 RPC 로 끝까지 확인(390px 라이트·다크), 실기기 확인

## 이후 후보
아래는 후보일 뿐 확정된 계획이 아니다.
- 학습 유형 추가(듣기·쓰기 등, D-003)
- ~~콘텐츠 확대(문장 레벨당 100개)~~ → M9-B-1 에서 완료·적용됨(문장 600개, 2026-12-05)
- 콘텐츠 확대(다른 목적의 맛보기, 레벨 정확도 검수, 단어 추가)
- ~~`ssong_build_quiz` 정리~~ → M8-A 에서 테스트 정리 + DROP 적용 완료(2026-12-04)
- 정식 론칭 전 점검: 개인정보 처리방침·상표(R-09), 카카오 공식 버튼 리소스(R-14), 자유 가입 어뷰즈·비용 한도(R-15), 말하기 입력 조작(R-26), 콘텐츠 공개(R-05), 공유 Supabase 분리(R-10), 친구 차단 여부(R-24)
- 1:1 단어 대결, 리그 승강제, 하트, 상점, 일본어 열기, 도메인·Cloudflare 이전, 네이티브 앱
