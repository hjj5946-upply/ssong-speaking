-- M5-A: 친구 삭제 + 친구 인원 상한
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / 정책 / 함수 / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. 이 파일은 데이터를 넣거나 지우지 않는다
-- (친구 행 DELETE 는 ssong_remove_friend 함수 "안"에서 사용자가 눌렀을 때만 일어난다).
-- 바뀌지 않는 것: XP 계산, 연속 출석, 단어·복습·말하기 선정과 판정, 친구 코드 발급, 실패 횟수 제한.
-- 기존 함수 중 교체하는 것(인자·반환형 동일):
--   ssong_add_friend     : 인원 상한 검사 추가 (새 status: friend_limit)
--   ssong_weekly_ranking : 응답에 friend_limit 추가 (화면이 상한 안내를 띄울 수 있게)

-- 1) 친구 인원 상한 (교체 단위): 한 사람이 가질 수 있는 친구 수. 값을 바꿀 때 이 함수만 바꾼다.
create function public.ssong_friend_limit()
returns int
language sql
immutable
set search_path = ''
as $$
  select 30
$$;

revoke execute on function public.ssong_friend_limit() from public, anon, authenticated;

-- 2) 친구 추가 RPC (기존 함수 교체: 인자 text·반환형 jsonb 동일)
-- 바뀐 점: 코드를 찾은 뒤 요청자·상대의 친구 수를 보고, 한쪽이라도 상한에 닿아 있으면 friend_limit 으로 거절한다.
-- 결과 status: ok(+ nickname) | invalid_code | self | already_friends | friend_limit(+ limit, whose)
--            | not_authenticated | not_registered | too_many_attempts
-- 검사 순서가 중요하다:
--   실패 횟수 제한 → 코드 확인(invalid_code 만 실패로 센다) → self → already_friends → 인원 상한
--   → friend_limit 은 코드를 맞게 입력한 경우이므로 실패 횟수에 넣지 않는다(기존 무차별 대입 방지 규칙과 충돌 없음).
-- whose: 'me' = 내 목록이 가득 참, 'friend' = 상대 목록이 가득 참 (둘 다면 'me')
create or replace function public.ssong_add_friend(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_window constant interval := interval '1 hour';
  v_max_failures constant int := 10;
  v_limit public.ssong_friend_code_failures%rowtype;
  v_code text;
  v_friend uuid;
  v_nickname text;
  v_max int := public.ssong_friend_limit();
  v_mine int;
  v_theirs int;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return jsonb_build_object('status', 'not_registered');
  end if;

  -- 실패 횟수 확인 (같은 사용자의 동시 요청이 한도를 넘지 않게 행 잠금)
  select * into v_limit from public.ssong_friend_code_failures f where f.user_id = v_uid for update;
  if found and v_limit.window_started_at > v_now - v_window and v_limit.failures >= v_max_failures then
    return jsonb_build_object('status', 'too_many_attempts');
  end if;

  v_code := regexp_replace(upper(btrim(coalesce(p_code, ''))), '[\s-]', '', 'g');
  if v_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$' then
    select c.user_id into v_friend from public.ssong_friend_codes c where c.code = v_code;
  end if;

  -- 없는 코드(형식 오류 포함) 또는 가입을 마치지 않은 사용자의 코드 → 실패 1회
  if v_friend is null or not exists (select 1 from public.ssong_profiles where user_id = v_friend) then
    insert into public.ssong_friend_code_failures as t (user_id, window_started_at, failures)
    values (v_uid, v_now, 1)
    on conflict (user_id) do update
       set window_started_at = case when t.window_started_at > v_now - v_window then t.window_started_at else v_now end,
           failures = case when t.window_started_at > v_now - v_window then t.failures + 1 else 1 end;
    return jsonb_build_object('status', 'invalid_code');
  end if;

  if v_friend = v_uid then
    return jsonb_build_object('status', 'self');
  end if;

  -- 두 사람의 프로필 행을 user_id 순서로 잠근다 → 동시 추가로 상한을 넘기지 않고, 잠금 순서가 같아 교착도 없다
  perform 1
     from public.ssong_profiles p
    where p.user_id in (v_uid, v_friend)
    order by p.user_id
      for update;

  if exists (select 1 from public.ssong_friendships f where f.user_id = v_uid and f.friend_id = v_friend) then
    return jsonb_build_object('status', 'already_friends');
  end if;

  select count(*) into v_mine from public.ssong_friendships f where f.user_id = v_uid;
  select count(*) into v_theirs from public.ssong_friendships f where f.user_id = v_friend;
  if v_mine >= v_max or v_theirs >= v_max then
    return jsonb_build_object(
      'status', 'friend_limit',
      'limit', v_max,
      'whose', case when v_mine >= v_max then 'me' else 'friend' end
    );
  end if;

  insert into public.ssong_friendships (user_id, friend_id, created_at)
  values (v_uid, v_friend, v_now), (v_friend, v_uid, v_now)
  on conflict (user_id, friend_id) do nothing;

  select p.nickname into v_nickname from public.ssong_profiles p where p.user_id = v_friend;
  return jsonb_build_object('status', 'ok', 'nickname', v_nickname);
end;
$$;

-- 3) 친구 삭제 RPC: 닉네임으로 상대를 지정한다.
-- 닉네임은 ssong_profiles 에서 대소문자 무시 유니크이므로 상대를 하나로 특정할 수 있고,
-- 랭킹 응답이 이미 닉네임만 내보내고 있어 화면에 user_id 를 새로 노출하지 않아도 된다.
-- 결과 status: ok(+ nickname) | not_found | not_authenticated | not_registered
-- - 내 친구가 아닌 닉네임(없는 닉네임, 남의 친구 관계, 내 닉네임)은 모두 not_found
-- - 두 사람의 친구 행 2개를 함께 지운다(양쪽 삭제). 상대에게 알림은 없다.
-- - 친구 코드는 그대로 남으므로 삭제 뒤 같은 코드로 다시 추가할 수 있다.
create function public.ssong_remove_friend(p_nickname text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_input text;
  v_friend uuid;
  v_nickname text;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return jsonb_build_object('status', 'not_registered');
  end if;

  v_input := btrim(coalesce(p_nickname, ''));
  if v_input = '' then
    return jsonb_build_object('status', 'not_found');
  end if;

  -- 내 친구 중에서만 찾는다(남의 관계는 보이지 않는다)
  select p.user_id, p.nickname into v_friend, v_nickname
    from public.ssong_friendships f
    join public.ssong_profiles p on p.user_id = f.friend_id
   where f.user_id = v_uid
     and lower(p.nickname) = lower(v_input);
  if v_friend is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  delete from public.ssong_friendships f
   where (f.user_id = v_uid and f.friend_id = v_friend)
      or (f.user_id = v_friend and f.friend_id = v_uid);

  return jsonb_build_object('status', 'ok', 'nickname', v_nickname);
end;
$$;

-- 4) 주간 랭킹 (내부용, 기존 함수 교체: 인자·반환형 동일)
-- 바뀐 점: friend_limit 필드 추가(화면이 "친구는 최대 N명" 안내를 띄울 수 있게). 나머지 집계·정렬은 M3 와 같다.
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
    select w.user_id, w.xp, p.nickname,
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
                 'is_me', r.user_id = p_user_id
               )
               order by r.rank
             )
        from ranked r
    ), '[]'::jsonb)
  )
$$;

-- 5) 실행 권한: 클라이언트용 RPC 는 로그인한 사용자(authenticated)만
-- (create or replace 한 함수는 기존 권한이 유지된다. 확인 차원에서 다시 적는다)
revoke execute on function public.ssong_weekly_ranking(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.ssong_add_friend(text) from public, anon;
grant execute on function public.ssong_add_friend(text) to authenticated;
revoke execute on function public.ssong_remove_friend(text) from public, anon;
grant execute on function public.ssong_remove_friend(text) to authenticated;
