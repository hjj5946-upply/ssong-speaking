-- M1-A 수정: 자유 가입(카카오 로그인 후 닉네임만)
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다.
-- ssong_invite_codes 테이블과 ssong_redeem_invite 함수는 지우지 않고 휴면 상태로 둔다(초대제 복귀용).

-- 가입 RPC: 프로필 생성만. 닉네임 검증·중복 처리는 ssong_redeem_invite 와 같은 규칙.
-- 결과는 텍스트 코드로 돌려준다:
--   ok | not_authenticated | already_registered | invalid_nickname | nickname_taken
create function public.ssong_register(p_nickname text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_nickname text;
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

  if exists (select 1 from public.ssong_profiles where lower(nickname) = lower(v_nickname)) then
    return 'nickname_taken';
  end if;

  -- 동시 가입으로 같은 사용자/닉네임이 먼저 들어간 경우 unique_violation 을 결과 코드로 바꾼다
  begin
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
revoke execute on function public.ssong_register(text) from public, anon;
grant execute on function public.ssong_register(text) to authenticated;
