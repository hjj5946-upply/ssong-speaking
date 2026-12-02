-- M5-B: 닉네임 변경 + 아바타
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / ALTER / 함수 / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다.
-- 기존 데이터 변경: ssong_profiles 에 avatar_key 열을 기본값 'a01' 로 더하는 것(기존 행이 기본값으로 채워짐)뿐이다.
--   UPDATE / DELETE 문은 없다. 프로필 수정은 아래 RPC 안에서 본인 행에만 일어난다.
-- 바뀌지 않는 것: XP 계산, 연속 출석, 랭킹 집계·정렬, 단어·복습·말하기 선정과 판정, 친구 추가·삭제 규칙.
-- 기존 함수 중 교체하는 것(인자·반환형 동일):
--   ssong_register       : 닉네임 규칙을 새 규칙 함수로 위임(정규식 복제 제거). 결과 코드·동작은 그대로
--   ssong_weekly_ranking : entries 각 항목에 avatar_key 추가(필드 추가만, 집계·정렬·기존 필드 그대로)

-- 1) 닉네임 규칙 (교체 단위, 단일 출처)
-- 가입(ssong_register)과 변경(ssong_change_nickname)이 같은 함수를 쓴다. 정규식을 두 곳에 적지 않는다.
-- 규칙: 앞뒤 공백 제거 후 2~12자, 한글 완성형 / 영문 / 숫자 / 밑줄 (화면 쪽 src/lib/auth/signup.ts 와 같은 규칙)
create function public.ssong_nickname_normalize(p_nickname text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(coalesce(p_nickname, ''))
$$;

create function public.ssong_nickname_valid(p_nickname text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select public.ssong_nickname_normalize(p_nickname) ~ '^[가-힣A-Za-z0-9_]{2,12}$'
$$;

-- 닉네임 변경 간격 (교체 단위): 값을 바꿀 때 이 함수만 바꾼다
create function public.ssong_nickname_cooldown()
returns interval
language sql
immutable
set search_path = ''
as $$
  select interval '7 days'
$$;

revoke execute on function public.ssong_nickname_normalize(text) from public, anon, authenticated;
revoke execute on function public.ssong_nickname_valid(text) from public, anon, authenticated;
revoke execute on function public.ssong_nickname_cooldown() from public, anon, authenticated;

-- 2) 아바타 허용 목록 (교체 단위, 단일 출처)
-- 나중에 잠금 해제 조건을 붙이려면 이 함수를 교체한다(사용자별 목록이 필요해지면 인자를 받는 함수로 교체).
-- 아래 CHECK 제약도 이 함수를 쓰므로 목록은 여기 한 곳에만 있다.
create function public.ssong_avatar_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['a01','a02','a03','a04','a05','a06','a07','a08','a09','a10','a11','a12']
$$;

revoke execute on function public.ssong_avatar_keys() from public, anon, authenticated;

-- 3) 프로필 열 2개 추가
-- nickname_changed_at: 마지막 닉네임 변경 시각. null = 아직 바꾼 적 없음(가입 직후 첫 변경은 즉시 허용)
-- avatar_key: 기본 'a01'. not null + 기본값이라 기존 행이 모두 'a01' 로 채워진다.
alter table public.ssong_profiles
  add column nickname_changed_at timestamptz;

alter table public.ssong_profiles
  add column avatar_key text not null default 'a01'
    constraint ssong_profiles_avatar_key_allowed check (avatar_key = any (public.ssong_avatar_keys()));

-- 열이 늘어도 접근 규칙은 그대로: RLS 로 본인 행 SELECT 만, 쓰기는 RPC 로만
-- (ssong_profiles 의 정책·권한은 20261201000000 에서 만든 것을 그대로 쓴다. 여기서 바꾸지 않는다.)

-- 4) 가입 RPC (기존 함수 교체: 인자 text·반환 text·결과 코드 동일)
-- 바뀐 점: 닉네임 정규화·형식 검사를 ssong_nickname_normalize / ssong_nickname_valid 로 위임한다.
-- avatar_key 는 열 기본값('a01')으로 들어가고, nickname_changed_at 은 null 로 남는다(첫 변경 즉시 허용).
create or replace function public.ssong_register(p_nickname text)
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

  v_nickname := public.ssong_nickname_normalize(p_nickname);
  if not public.ssong_nickname_valid(v_nickname) then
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

-- 5) 닉네임 변경 RPC
-- 결과: {status: ok, nickname, next_change_at}
--     | {status: cooldown, next_change_at}
--     | {status: invalid_nickname | nickname_taken | same_nickname | not_authenticated | not_registered}
-- 규칙(가입과 같은 함수를 쓴다): 앞뒤 공백 제거 후 2~12자, 한글/영문/숫자/밑줄, 대소문자 무시 중복 금지.
-- 검사 순서: 로그인 → 가입 → 형식 → 같은 닉네임 → 쿨다운 → 중복 → 저장
--   - same_nickname 을 먼저 보므로 아무것도 바꾸지 않는 요청이 쿨다운을 쓰지 않는다.
--   - 쿨다운을 중복보다 먼저 보므로 쿨다운 중에는 "그 닉네임이 있는지" 가 새지 않는다.
--   - 대소문자만 바꾸는 것은 변경으로 본다(내 닉네임이므로 nickname_taken 이 아니다).
-- 7일에 1회는 서버가 강제한다(화면 비활성화만으로 막지 않는다).
create function public.ssong_change_nickname(p_nickname text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_profile public.ssong_profiles%rowtype;
  v_nickname text;
  v_next timestamptz;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;

  -- 같은 사용자의 동시 변경으로 쿨다운을 건너뛰지 못하게 행 잠금
  select * into v_profile from public.ssong_profiles p where p.user_id = v_uid for update;
  if not found then
    return jsonb_build_object('status', 'not_registered');
  end if;

  v_nickname := public.ssong_nickname_normalize(p_nickname);
  if not public.ssong_nickname_valid(v_nickname) then
    return jsonb_build_object('status', 'invalid_nickname');
  end if;

  if v_nickname = v_profile.nickname then
    return jsonb_build_object('status', 'same_nickname');
  end if;

  if v_profile.nickname_changed_at is not null then
    v_next := v_profile.nickname_changed_at + public.ssong_nickname_cooldown();
    if v_next > v_now then
      return jsonb_build_object('status', 'cooldown', 'next_change_at', v_next);
    end if;
  end if;

  -- 대소문자 무시 중복 (내 행은 제외 → 대소문자만 바꾸는 것은 허용)
  if exists (
    select 1 from public.ssong_profiles p
     where lower(p.nickname) = lower(v_nickname)
       and p.user_id <> v_uid
  ) then
    return jsonb_build_object('status', 'nickname_taken');
  end if;

  begin
    update public.ssong_profiles
       set nickname = v_nickname,
           nickname_changed_at = v_now
     where user_id = v_uid;
  exception
    when unique_violation then
      -- 동시에 같은 닉네임을 먼저 가져간 경우
      return jsonb_build_object('status', 'nickname_taken');
  end;

  return jsonb_build_object(
    'status', 'ok',
    'nickname', v_nickname,
    'next_change_at', v_now + public.ssong_nickname_cooldown()
  );
end;
$$;

-- 6) 아바타 저장 RPC
-- 결과: {status: ok, avatar_key} | {status: invalid_avatar | not_authenticated | not_registered}
-- 허용 목록은 ssong_avatar_keys() 한 곳에서 관리한다(열 CHECK 제약도 같은 함수를 쓴다).
-- 본인 행만 바꾼다(auth.uid() 로 고정, 다른 사용자 지정 수단이 없다).
create function public.ssong_set_avatar(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_key text := btrim(coalesce(p_key, ''));
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return jsonb_build_object('status', 'not_registered');
  end if;

  if not (v_key = any (public.ssong_avatar_keys())) then
    return jsonb_build_object('status', 'invalid_avatar');
  end if;

  update public.ssong_profiles
     set avatar_key = v_key
   where user_id = v_uid;

  return jsonb_build_object('status', 'ok', 'avatar_key', v_key);
end;
$$;

-- 7) 주간 랭킹 (내부용, 기존 함수 교체: 인자·반환형 동일)
-- 바뀐 점: entries 각 항목에 avatar_key 추가. 집계·정렬·friend_count·friend_limit·기존 필드는 M5-A 와 같다.
-- 노출 범위도 그대로: 나 + 내 친구의 닉네임·XP·연속 출석·아바타만 넣는다(user_id 등은 넣지 않는다).
create or replace function public.ssong_weekly_ranking(p_user_id uuid, p_now timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select public.ssong_week_start(p_now) as ws
  ),
  members as (
    select p_user_id as user_id
    union
    select f.friend_id from public.ssong_friendships f where f.user_id = p_user_id
  ),
  weekly as (
    select m.user_id,
           coalesce(sum(e.xp), 0)::int as xp,
           max(e.created_at) as last_xp_at
      from members m
      cross join bounds b
      left join public.ssong_xp_events e
        on e.user_id = m.user_id
       and e.created_at >= b.ws
       and e.created_at <= p_now
     group by m.user_id
  ),
  ranked as (
    select w.user_id, w.xp, p.nickname, p.avatar_key,
           row_number() over (order by w.xp desc, w.last_xp_at asc nulls last, lower(p.nickname), w.user_id) as rank
      from weekly w
      join public.ssong_profiles p on p.user_id = w.user_id
  )
  select jsonb_build_object(
    'status', 'ok',
    'week_start', ((select ws from bounds) at time zone 'Asia/Seoul')::date,
    'friend_count', (select count(*) from members) - 1,
    'friend_limit', public.ssong_friend_limit(),
    'entries', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'rank', r.rank,
                 'nickname', r.nickname,
                 'xp', r.xp,
                 'streak', (select s.streak from public.ssong_streak(r.user_id, p_now) s),
                 'is_me', r.user_id = p_user_id,
                 'avatar_key', r.avatar_key
               )
               order by r.rank
             )
        from ranked r
    ), '[]'::jsonb)
  )
$$;

-- 8) 실행 권한: 클라이언트용 RPC 는 로그인한 사용자(authenticated)만
-- (create or replace 한 함수는 기존 권한이 유지된다. 확인 차원에서 다시 적는다)
revoke execute on function public.ssong_weekly_ranking(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.ssong_register(text) from public, anon;
grant execute on function public.ssong_register(text) to authenticated;
revoke execute on function public.ssong_change_nickname(text) from public, anon;
grant execute on function public.ssong_change_nickname(text) to authenticated;
revoke execute on function public.ssong_set_avatar(text) from public, anon;
grant execute on function public.ssong_set_avatar(text) to authenticated;
