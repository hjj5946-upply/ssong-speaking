-- M1-B-0: 사용자 학습 설정(배울 언어·학습 목적·수준)
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / 정책 / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다.

-- 1) 설정 테이블: 사용자당 한 행
create table public.ssong_user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  lang text not null default 'en',
  purpose text not null,
  level smallint not null
    constraint ssong_user_settings_level_range check (level between 0 and 5),
  updated_at timestamptz not null default now()
);

-- 2) RLS: 본인 행 조회만. INSERT/UPDATE/DELETE 정책은 만들지 않는다(쓰기는 RPC 로만).
alter table public.ssong_user_settings enable row level security;

create policy ssong_user_settings_select_own
  on public.ssong_user_settings
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- 테이블 권한도 최소로 (Supabase 기본 권한 부여를 이 테이블에 한해 회수)
revoke all on table public.ssong_user_settings from anon, authenticated;
grant select on table public.ssong_user_settings to authenticated;

-- 3) 설정 저장 RPC: 값 검증 후 upsert.
-- 결과는 텍스트 코드로 돌려준다:
--   ok | not_authenticated | not_registered | invalid_lang | invalid_purpose | invalid_level
create function public.ssong_save_settings(p_lang text, p_purpose text, p_level int)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return 'not_authenticated';
  end if;

  -- 가입(닉네임)을 마친 사용자만
  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return 'not_registered';
  end if;

  if p_lang is null or p_lang not in ('en', 'ja', 'ko') then
    return 'invalid_lang';
  end if;

  if p_purpose is null or p_purpose not in ('daily', 'travel', 'vocab', 'business', 'exam') then
    return 'invalid_purpose';
  end if;

  if p_level is null or p_level < 0 or p_level > 5 then
    return 'invalid_level';
  end if;

  insert into public.ssong_user_settings (user_id, lang, purpose, level, updated_at)
  values (v_uid, p_lang, p_purpose, p_level::smallint, now())
  on conflict (user_id) do update
    set lang = excluded.lang,
        purpose = excluded.purpose,
        level = excluded.level,
        updated_at = excluded.updated_at;

  return 'ok';
end;
$$;

-- 실행 권한: 로그인한 사용자(authenticated)만
revoke execute on function public.ssong_save_settings(text, text, int) from public, anon;
grant execute on function public.ssong_save_settings(text, text, int) to authenticated;
