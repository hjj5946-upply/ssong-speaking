# 07. 초대 코드 발급 (총괄용)

> **휴면 (2026-12-01, D-037)**: 자유 가입으로 전환해 지금은 초대 코드를 쓰지 않는다. 가입은 `ssong_register`(닉네임만)로 한다. `ssong_invite_codes` 테이블과 `ssong_redeem_invite` 함수는 초대제 복귀용으로 남겨 두었으며, 아래 내용은 복귀할 때를 위한 참고 자료다. 지금 코드를 발급해도 가입 화면에서 쓰이지 않는다.

초대 코드는 `public.ssong_invite_codes` 테이블에 있고, 클라이언트(anon/authenticated)는 이 테이블을 전혀 읽거나 쓸 수 없다(RLS 정책 없음 + 권한 회수).
발급은 총괄이 **Supabase 대시보드 → SQL Editor**에서 아래 SQL을 직접 실행한다.

## 규칙
- 10자리, 영문 대문자 + 숫자. 헷갈리는 글자 `0 O 1 I`는 쓰지 않는다 → 32글자(`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
- 저장은 하이픈 없이 한다. 전달할 때는 읽기 쉽게 `ABCDE-FGHJK`처럼 5자리씩 끊어도 된다(입력 시 하이픈·대소문자·앞뒤 공백은 무시됨).
- 1회용. 사용되면 `used_by`, `used_at`이 채워진다.

## 코드 발급 (예: 3개, 메모 "친구 초대")
```sql
with gen as (
  -- 코드마다 무작위 10바이트 (pgcrypto, Supabase 는 extensions 스키마에 설치되어 있음)
  select n, extensions.gen_random_bytes(10) as b
  from generate_series(1, 3) as n           -- ← 만들 개수
)
insert into public.ssong_invite_codes (code, note)
select
  string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b, i) % 32 + 1, 1), '' order by i),
  '친구 초대'                                -- ← 메모 (누구에게 줄지 등)
from gen cross join generate_series(0, 9) as i
group by n, b
returning code, substr(code, 1, 5) || '-' || substr(code, 6, 5) as share_as;
```
- 32글자에서 바이트 값 % 32로 고르므로 글자별 확률이 균등하다.
- 아주 드물게 기존 코드와 겹치면 기본 키 오류가 난다. 그때는 다시 실행하면 된다.
- `extensions.gen_random_bytes`가 없다는 오류가 나면 대시보드 → Database → Extensions에서 pgcrypto 활성 여부를 확인한다(이 경우 임의로 설치하지 말고 기획자와 상의).

## 조회
```sql
-- 미사용 코드
select code, note, created_at from public.ssong_invite_codes where used_by is null order by created_at desc;

-- 사용된 코드와 가입한 닉네임
select c.code, c.note, c.used_at, p.nickname
from public.ssong_invite_codes c
left join public.ssong_profiles p on p.user_id = c.used_by
where c.used_by is not null
order by c.used_at desc;
```

## 미사용 코드 회수(삭제)
```sql
delete from public.ssong_invite_codes where code = 'ABCDEFGHJK' and used_by is null;
```
