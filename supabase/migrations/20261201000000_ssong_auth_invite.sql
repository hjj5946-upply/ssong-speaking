-- M1-A: 쏭스피킹 가입(초대 코드 + 닉네임)
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / 정책 / 함수만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다.

-- 1) 프로필: 가입을 마친 사용자. 닉네임 외 개인정보는 저장하지 않는다.
create table public.ssong_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null
    constraint ssong_profiles_nickname_format check (nickname ~ '^[가-힣A-Za-z0-9_]{2,12}$'),
  created_at timestamptz not null default now()
);

-- 닉네임은 대소문자 무시 유니크
create unique index ssong_profiles_nickname_lower_key on public.ssong_profiles (lower(nickname));

-- 2) 초대 코드: 1회용. 코드는 정규화된 형태(대문자·숫자, 하이픈 없음)로 저장한다.
create table public.ssong_invite_codes (
  code text primary key
    constraint ssong_invite_codes_code_format check (code ~ '^[A-Z0-9]+$'),
  note text,
  created_at timestamptz not null default now(),
  used_by uuid,
  used_at timestamptz,
  constraint ssong_invite_codes_used_pair check ((used_by is null) = (used_at is null))
);

-- 3) RLS: 두 테이블 모두 켠다.
alter table public.ssong_profiles enable row level security;
alter table public.ssong_invite_codes enable row level security;

-- profiles: 본인 행 조회만 허용. INSERT/UPDATE/DELETE 정책은 만들지 않는다(가입은 RPC 로만).
create policy ssong_profiles_select_own
  on public.ssong_profiles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- invite_codes: 정책 없음 → 클라이언트(anon/authenticated) 접근 전부 차단.

-- 테이블 권한도 최소로 줄인다 (Supabase 기본 권한 부여를 ssong_ 테이블에 한해 회수).
revoke all on table public.ssong_invite_codes from anon, authenticated;
revoke all on table public.ssong_profiles from anon, authenticated;
grant select on table public.ssong_profiles to authenticated;

-- 4) 가입 RPC: 초대 코드 사용 + 프로필 생성.
-- 결과는 텍스트 코드로 돌려준다:
--   ok | not_authenticated | already_registered | invalid_nickname | nickname_taken | invalid_code | code_used
create function public.ssong_redeem_invite(p_code text, p_nickname text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_nickname text;
  v_used_code text;
begin
  if v_uid is null then
    return 'not_authenticated';
  end if;

  if exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return 'already_registered';
  end if;

  -- 닉네임: 앞뒤 공백 제거 후 2~12자, 한글/영문/숫자/밑줄
  v_nickname := btrim(coalesce(p_nickname, ''));
  if v_nickname !~ '^[가-힣A-Za-z0-9_]{2,12}$' then
    return 'invalid_nickname';
  end if;

  -- 코드 정규화: trim → 대문자 → 하이픈 제거
  v_code := replace(upper(btrim(coalesce(p_code, ''))), '-', '');
  if v_code = '' then
    return 'invalid_code';
  end if;

  if exists (select 1 from public.ssong_profiles where lower(nickname) = lower(v_nickname)) then
    return 'nickname_taken';
  end if;

  -- 코드 사용 처리와 프로필 생성을 한 블록으로 묶는다.
  -- 프로필 생성이 실패하면(동시 가입으로 닉네임/사용자 중복) 코드 사용 처리도 함께 되돌린다.
  begin
    -- 미사용 코드만 한 문장으로 사용 처리 → 같은 코드를 동시에 써도 한 명만 성공한다
    update public.ssong_invite_codes
       set used_by = v_uid,
           used_at = now()
     where code = v_code
       and used_by is null
    returning code into v_used_code;

    if v_used_code is null then
      if exists (select 1 from public.ssong_invite_codes where code = v_code) then
        return 'code_used';
      end if;
      return 'invalid_code';
    end if;

    insert into public.ssong_profiles (user_id, nickname)
    values (v_uid, v_nickname);
  exception
    when unique_violation then
      if exists (select 1 from public.ssong_profiles where user_id = v_uid) then
        return 'already_registered';
      end if;
      return 'nickname_taken';
  end;

  return 'ok';
end;
$$;

-- 실행 권한: 로그인한 사용자(authenticated)만
revoke execute on function public.ssong_redeem_invite(text, text) from public, anon;
grant execute on function public.ssong_redeem_invite(text, text) to authenticated;
