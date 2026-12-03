-- M7-A: 전체 랭킹 + 랭킹 공개 설정
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / ALTER / 함수 / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. 새 테이블도 없다.
-- 기존 데이터 변경: ssong_profiles 에 ranking_public 열을 기본값 true 로 더하는 것(기존 행이 모두 true 로 채워짐)뿐이다.
--   UPDATE / DELETE 문은 없다. 공개 여부 변경은 아래 RPC 안에서 본인 행에만 일어난다(D-060 과 같은 해석).
-- 바뀌지 않는 것: XP 계산·상한, 연속 출석, 주간 집계 기간, 랭킹 정렬 규칙, 단어·복습·말하기·문장 만들기, 친구 추가·삭제.
-- 기존 함수 중 교체하는 것(인자·반환형·응답 필드 모양 동일):
--   ssong_weekly_ranking : 주간 합산·정렬을 새 공용 내부 함수(ssong_weekly_rank_rows)에 위임한다.
--                          응답 필드·값·정렬·friend_count·friend_limit 은 그대로다(규칙을 옮긴 것일 뿐 바꾸지 않았다).
-- 집계 기간(월요일 0시 KST ~ 지금)과 동점 규칙은 ssong_weekly_rank_rows 한 곳에만 있다.
--   친구 랭킹과 전체 랭킹이 같은 함수를 쓰므로 두 화면의 순위 규칙이 어긋날 수 없다.

-- 1) 전체 랭킹 공개 여부 열 추가
-- 기본값 true: 기존 사용자는 전원 공개 상태가 된다(원하면 내 정보에서 끌 수 있다).
-- 열이 늘어도 접근 규칙은 그대로: RLS 로 본인 행 SELECT 만, 쓰기는 RPC 로만
-- (ssong_profiles 의 정책·권한은 20261201000000 에서 만든 것을 그대로 쓴다. 여기서 바꾸지 않는다.)
alter table public.ssong_profiles
  add column ranking_public boolean not null default true;

-- 2) 전체 랭킹 목록 길이 (교체 단위, 단일 출처): 값을 바꿀 때 이 함수만 바꾼다
create function public.ssong_global_ranking_size()
returns int
language sql
immutable
set search_path = ''
as $$
  select 50
$$;

revoke execute on function public.ssong_global_ranking_size() from public, anon, authenticated;

-- 3) 주간 순위 행 (내부용, 공용): 주어진 사용자 집합의 이번 주 XP 합과 순위
-- 집계 기간: 주 시작(월 0시 KST) <= XP 기록 시각 <= p_now
-- 정렬(동점 규칙): XP 많은 순 → 이번 주 마지막 XP 를 먼저 달성한 사람 → 닉네임(대소문자 무시) → user_id
--   이 규칙은 여기 한 곳에만 적는다. 친구 랭킹(ssong_weekly_ranking)과 전체 랭킹(ssong_global_ranking)이 같이 쓴다.
-- 프로필이 없는 사용자는 결과에서 빠진다(기존 친구 랭킹과 같다: 가입하지 않은 사용자는 순위에 넣지 않는다).
-- XP 가 0 인 사용자도 행으로 돌려준다(XP 내림차순이라 항상 맨 뒤다). 걸러내는 것은 부르는 쪽이 정한다.
create function public.ssong_weekly_rank_rows(p_user_ids uuid[], p_now timestamptz)
returns table (user_id uuid, xp int, last_xp_at timestamptz, nickname text, avatar_key text, rank bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select public.ssong_week_start(p_now) as ws
  ),
  members as (
    select p.user_id
      from public.ssong_profiles p
     where p.user_id = any (p_user_ids)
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
  )
  select w.user_id, w.xp, w.last_xp_at, p.nickname, p.avatar_key,
         row_number() over (order by w.xp desc, w.last_xp_at asc nulls last, lower(p.nickname), w.user_id) as rank
    from weekly w
    join public.ssong_profiles p on p.user_id = w.user_id
$$;

revoke execute on function public.ssong_weekly_rank_rows(uuid[], timestamptz) from public, anon, authenticated;

-- 4) 주간 친구 랭킹 (내부용, 기존 함수 교체: 인자·반환형 동일)
-- 바뀐 점: 주간 합산·정렬을 ssong_weekly_rank_rows 로 위임한다(규칙 복제 제거).
-- 그대로인 것: 대상(나 + 내 친구), 응답 필드와 값, 정렬, friend_count(프로필이 없는 친구도 센다), friend_limit.
-- 노출 범위도 그대로: 나 + 내 친구의 닉네임·XP·연속 출석·아바타만 넣는다(user_id 등은 넣지 않는다).
create or replace function public.ssong_weekly_ranking(p_user_id uuid, p_now timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with members as (
    select p_user_id as user_id
    union
    select f.friend_id from public.ssong_friendships f where f.user_id = p_user_id
  ),
  ranked as (
    select r.user_id, r.xp, r.nickname, r.avatar_key, r.rank
      from public.ssong_weekly_rank_rows(array(select m.user_id from members m), p_now) r
  )
  select jsonb_build_object(
    'status', 'ok',
    'week_start', (public.ssong_week_start(p_now) at time zone 'Asia/Seoul')::date,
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

-- 5) 전체 랭킹 (내부용): 공개 사용자 중 이번 주 XP 상위 N 명 + 내 순위
-- 대상: ranking_public = true 이고 이번 주 XP > 0 인 사용자. 순위는 공개 사용자끼리만 매긴다.
--   비공개 사용자는 목록에 없고, 다른 사람의 순위 계산에도 들어가지 않는다.
-- 내 순위(me.rank): "공개 사용자 + 나" 집합에서 계산해 나에게만 돌려준다.
--   - 내가 공개면 그 집합이 공개 사용자 집합과 같으므로 목록의 내 순위와 같은 값이다.
--   - 내가 비공개면 "공개한 사람들 사이에서 내가 몇 등일지"가 되고, 다른 비공개 사용자는 여기서도 빠진다.
--   - 이번 주 XP 가 0 이면 null (순위 없음).
-- 응답에 넣는 것: 순위·닉네임·아바타·주간 XP·연속 출석·본인 여부뿐이다. user_id 는 어디에도 넣지 않는다.
create function public.ssong_global_ranking(p_user_id uuid, p_now timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine_public as (
    select coalesce((select p.ranking_public from public.ssong_profiles p where p.user_id = p_user_id), false) as yes
  ),
  public_ids as (
    select array(select p.user_id from public.ssong_profiles p where p.ranking_public) as ids
  ),
  me_ids as (
    select case
             when (select yes from mine_public) then (select ids from public_ids)
             else (select ids from public_ids) || p_user_id
           end as ids
  ),
  listed as (
    select r.user_id, r.xp, r.nickname, r.avatar_key, r.rank
      from public.ssong_weekly_rank_rows((select ids from public_ids), p_now) r
     where r.xp > 0
  ),
  mine as (
    select r.xp, r.nickname, r.avatar_key, r.rank
      from public.ssong_weekly_rank_rows((select ids from me_ids), p_now) r
     where r.user_id = p_user_id
  )
  select jsonb_build_object(
    'status', 'ok',
    'week_start', (public.ssong_week_start(p_now) at time zone 'Asia/Seoul')::date,
    'total_ranked', (select count(*) from listed),
    'entries', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'rank', t.rank,
                 'nickname', t.nickname,
                 'avatar_key', t.avatar_key,
                 'weekly_xp', t.xp,
                 'streak', (select s.streak from public.ssong_streak(t.user_id, p_now) s),
                 'is_me', t.user_id = p_user_id
               )
               order by t.rank
             )
        from (
          select l.user_id, l.xp, l.nickname, l.avatar_key, l.rank
            from listed l
           order by l.rank
           limit public.ssong_global_ranking_size()
        ) t
    ), '[]'::jsonb),
    'me', jsonb_build_object(
      'rank', (select case when m.xp > 0 then m.rank end from mine m),
      'weekly_xp', coalesce((select m.xp from mine m), 0),
      'streak', coalesce((select s.streak from public.ssong_streak(p_user_id, p_now) s), 0),
      'nickname', (select m.nickname from mine m),
      'avatar_key', (select m.avatar_key from mine m),
      'public', (select yes from mine_public)
    )
  )
$$;

revoke execute on function public.ssong_global_ranking(uuid, timestamptz) from public, anon, authenticated;

-- 6) 전체 랭킹 RPC
-- 결과: {status: ok, week_start, total_ranked,
--        entries: [{rank, nickname, avatar_key, weekly_xp, streak, is_me}],
--        me: {rank, weekly_xp, streak, nickname, avatar_key, public}}
--     | {status: not_authenticated | not_registered}
create function public.ssong_get_global_ranking()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return jsonb_build_object('status', 'not_registered');
  end if;
  return public.ssong_global_ranking(v_uid, now());
end;
$$;

-- 7) 내 공개 여부 조회 RPC
-- 결과: {status: ok, public} | {status: not_authenticated | not_registered}
-- 내 정보의 스위치 초기값용. 앱 전체가 쓰는 프로필 조회(select)에 새 열을 넣지 않기 위해 따로 둔다
-- (열이 아직 없는 서버에서 프로필 조회가 깨지면 앱 전체가 열리지 않는다. M5-B 때 겪은 문제를 되풀이하지 않는다.)
create function public.ssong_get_ranking_public()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_public boolean;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  select p.ranking_public into v_public from public.ssong_profiles p where p.user_id = v_uid;
  if v_public is null then
    return jsonb_build_object('status', 'not_registered');
  end if;
  return jsonb_build_object('status', 'ok', 'public', v_public);
end;
$$;

-- 8) 공개 여부 변경 RPC
-- 결과: {status: ok, public} | {status: invalid_value | not_authenticated | not_registered}
-- 본인 행만 바꾼다(auth.uid() 로 고정, 다른 사용자를 지정할 수단이 없다).
create function public.ssong_set_ranking_public(p_public boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return jsonb_build_object('status', 'not_registered');
  end if;
  if p_public is null then
    return jsonb_build_object('status', 'invalid_value');
  end if;

  update public.ssong_profiles
     set ranking_public = p_public
   where user_id = v_uid;

  return jsonb_build_object('status', 'ok', 'public', p_public);
end;
$$;

-- 9) 실행 권한: 클라이언트용 RPC 는 로그인한 사용자(authenticated)만, 내부 함수는 실행 권한 없음
-- (create or replace 한 ssong_weekly_ranking 은 기존 권한이 유지된다. 확인 차원에서 다시 적는다)
revoke execute on function public.ssong_weekly_ranking(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.ssong_get_global_ranking() from public, anon;
grant execute on function public.ssong_get_global_ranking() to authenticated;
revoke execute on function public.ssong_get_ranking_public() from public, anon;
grant execute on function public.ssong_get_ranking_public() to authenticated;
revoke execute on function public.ssong_set_ranking_public(boolean) from public, anon;
grant execute on function public.ssong_set_ranking_public(boolean) to authenticated;
