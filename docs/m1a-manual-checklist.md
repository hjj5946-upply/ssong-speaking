# M1-A 수동 검증 체크리스트 (로그인·가입)

OAuth와 RLS는 자동 테스트 대상이 아니다. 마이그레이션 적용 후 총괄이 직접 확인하고 결과를 적는다.

## 0. 사전 준비
- [ ] 마이그레이션 적용 완료 (`supabase/migrations/20261201000000_ssong_auth_invite.sql`, `20261201010000_ssong_register.sql`)
- [ ] Supabase → Authentication → Providers → Kakao 활성화, REST API 키·Client Secret 입력
- [ ] Supabase "Allow users without an email" 켜짐
- [x] (총괄 등록 완료, 2026-12-01) Supabase → Authentication → URL Configuration → **Redirect URLs에 추가**(Site URL은 바꾸지 않음):
  - `http://localhost:3000/auth/callback/`
  - `https://<아이디>.github.io/<저장소명>/auth/callback/`
- [ ] 카카오 디벨로퍼스 → 카카오 로그인 Redirect URI에 `https://<프로젝트>.supabase.co/auth/v1/callback`
- [ ] 카카오 동의항목: 닉네임, 프로필 사진만 설정(이메일 없음)
- ~~`docs/07-invite-codes.md`로 테스트용 초대 코드 발급~~ → 자유 가입 전환(D-037)으로 불필요

## 1. 정상 흐름 (로컬 `npm run dev`)
| # | 확인 | 결과 |
|---|---|---|
| 1 | `/` 접속 → 랜딩(소개, 특징 3개, 카카오 버튼, 테마 토글, 하단 음성 실험실 링크) | |
| 2 | 카카오로 시작하기 → 카카오 동의 화면에 이메일 항목이 없다 | |
| 3 | 동의 후 `/auth/callback/` → `/onboarding/`으로 이동 | |
| 4 | 닉네임 칸에 카카오 닉네임이 기본값으로 들어 있다 | |
| 5 | 온보딩에 초대 코드 칸이 없고, 닉네임만 제출 → `/home/` "OO님 환영해요" | |
| 6 | 새로고침해도 로그인 유지(홈 그대로) | |
| 7 | 로그아웃 → 랜딩 복귀 | |
| 8 | 다시 로그인 → 온보딩 없이 바로 홈 | |
| 9 | 로그인 상태에서 `/` 접속 시 랜딩이 번쩍 보이지 않고 로딩 → 홈 | |

## 2. 접근 통제
| # | 확인 | 기대 | 결과 |
|---|---|---|---|
| 10 | 비로그인으로 `/home/` 직접 접속 | `/`로 이동 | |
| 11 | 비로그인으로 `/onboarding/` 직접 접속 | `/`로 이동 | |
| 12 | 로그인했지만 가입 전 `/home/` 접속 | `/onboarding/`으로 이동 | |
| 13 | 가입 후 `/onboarding/` 접속 | `/home/`으로 이동 | |
| 14 | 카카오 동의 화면에서 취소 | 콜백에서 "로그인이 취소되었어요" + 다시 시도 버튼 | |

## 3. 닉네임 오류
초대 코드 항목(15~18, 21)은 자유 가입 전환(D-037)으로 삭제했다. 번호는 기존 기록과 맞추려고 그대로 둔다.
| # | 확인 | 기대 문구(요지) | 결과 |
|---|---|---|---|
| 19 | **닉네임 중복**(다른 계정이 쓴 닉네임, 대소문자만 다르게도) | 이미 누가 쓰고 있는 닉네임이에요 | |
| 20 | 닉네임 1자 / 13자 / 공백·특수문자 포함 | 각각 길이·글자 안내 | |
| 21-1 | 닉네임 오류로 실패한 뒤 고쳐서 재시도 | 정상 가입 | |

## 4. RLS (SQL Editor 또는 브라우저 콘솔)
SQL Editor에서 특정 사용자로 가장해 확인한다(끝에 `rollback`이라 데이터는 바뀌지 않는다). 대시보드 SQL Editor의 역할 선택 기능을 써도 된다.
```sql
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"<가입한 사용자 user_id>","role":"authenticated"}', true);
select * from public.ssong_profiles;          -- 22: 본인 1행만
-- insert into public.ssong_profiles (user_id, nickname) values ('<user_id>', 'test01');  -- 23 (오류 후엔 rollback 하고 다시 begin)
select * from public.ssong_invite_codes;      -- 25 (휴면 테이블, 여전히 접근 불가여야 함)
rollback;
```
비로그인(anon)은 `set local role anon;` 으로 바꿔 확인한다.
| # | 확인 | 기대 | 결과 |
|---|---|---|---|
| 22 | **타인 프로필 조회**: 로그인 사용자로 `select * from ssong_profiles` | 본인 1행만 보임 | |
| 23 | 로그인 사용자로 `insert into ssong_profiles ...` | 권한 오류 | |
| 24 | 로그인 사용자로 `update ssong_profiles set nickname = ...` | 권한 오류 | |
| 25 | 로그인 사용자로 `select * from ssong_invite_codes` | 권한 오류(또는 0행) | |
| 26 | 비로그인(anon)으로 `rpc('ssong_register', …)` (휴면 `ssong_redeem_invite`도 같음) | 권한 오류 | |
| 27 | 비로그인(anon)으로 `select * from ssong_profiles` | 권한 오류(또는 0행) | |

## 5. 배포 환경 (GitHub Pages)
| # | 확인 | 결과 |
|---|---|---|
| 28 | 저장소 Actions Variables에 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` 등록 후 배포 | |
| 29 | 배포 주소에서 1번 흐름 전체 (하위 경로 `/저장소명/auth/callback/`으로 복귀) | |
| 30 | 갤럭시 Chrome, 아이폰 Safari, 아이폰 홈 화면 설치 모드에서 로그인 | |
