-- M10-B: 업적 배지 28개 + 대표 배지(랭킹 표시)
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / 함수 / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. ssong_ 테이블 데이터 INSERT / UPDATE / DELETE 도 없다
-- (배지 기록 INSERT·확인 표시 UPDATE·대표 배지 upsert 는 아래 RPC "안"에서 사용자가 부를 때 본인 행에만 일어난다).
-- 배지 조건은 기존 학습 기록을 읽기만 해서 서버가 계산한다. 보상 XP 는 없다(XP 기록에 쓰지 않는다).
-- 바뀌지 않는 것: XP 계산·상한, 출석 규칙, SRS(ssong_srs_next), 주간 집계 기간·랭킹 정렬·동점 규칙(ssong_weekly_rank_rows),
--                 홈 대시보드·오늘의 학습 체크리스트, 학습 기능 전부, 기존 응답 키.
-- 기존 함수 중 교체하는 것(인자·반환형 동일):
--   ssong_streak         : 출석일 목록을 새 내부 함수 ssong_attendance_days 로 옮기고 그것을 읽는다
--                          (출석 정의는 20261225000000 의 것과 글자 그대로 같다. 결과 불변. 배지의 "최장 연속"과 단일 출처)
--   ssong_weekly_ranking : entries 각 항목에 badge_key(대표 배지, 없으면 null) 추가 — 추가만, 기존 키·값·정렬 그대로
--   ssong_global_ranking : entries 각 항목과 me 에 badge_key 추가 — 추가만, 공개 규칙·정렬·내 순위 계산 그대로
-- 공용 순위 함수 ssong_weekly_rank_rows 는 교체하지 않는다(반환 열을 늘리려면 DROP 이 필요하다. 대표 배지는 순위와 무관하므로
-- 응답을 만드는 두 함수에서 붙인다).
-- 응답에는 user_id 를 넣지 않는다. 날짜 기준은 한국 시간(Asia/Seoul), 주는 월요일 0시(KST)에 시작한다.

-- 1) 배지 키 (교체 단위, 단일 출처): 28개. 순서가 화면의 카테고리·표시 순서다.
--    아래 CHECK 제약과 모든 배지 RPC 가 이 함수를 쓰므로 목록은 여기 한 곳에만 있다(화면 목록 src/lib/badges/badges.ts 와 같은 순서·값).
create function public.ssong_badge_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'streak_3', 'streak_7', 'streak_14', 'streak_30', 'streak_100',
    'word_first_set', 'words_50', 'words_200', 'words_500', 'box5_10', 'box5_50',
    'squiz_first', 'squiz_10', 'sreview_first',
    'speak_first', 'speak_20',
    'build_first', 'build_10',
    'spell_first', 'spell_10',
    'perfect_1', 'perfect_10',
    'today_all', 'friend_1', 'friend_5', 'week_300', 'week_1000', 'all_rounder'
  ]
$$;

revoke execute on function public.ssong_badge_keys() from public, anon, authenticated;

-- 2) 배지 획득 기록: 사용자·배지당 한 행. 지우지 않는다(한 번 얻은 배지는 조건이 깨져도 유지).
--    earned_at: 달성 시각(기록으로 알 수 있으면 그 시각, 날짜만 알면 그날 0시 KST, 모르면 동기화 시각)
--    seen: 내 정보의 배지 모음에서 확인했는지(false = NEW 표시). 이 열만 ssong_mark_badges_seen 이 바꾼다.
--    created_at: 기록을 만든 시각(동기화 시각)
create table public.ssong_user_badges (
  user_id uuid not null references auth.users (id) on delete cascade,
  badge_key text not null
    constraint ssong_user_badges_key_allowed check (badge_key = any (public.ssong_badge_keys())),
  earned_at timestamptz not null,
  seen boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, badge_key)
);

-- 3) 대표 배지: 사용자당 한 행. badge_key 가 null 이면 대표 배지 없음.
--    (user_id, badge_key) 외래 키 → 획득 기록에 있는 배지만 대표로 둘 수 있다(null 은 외래 키 검사 대상이 아니다).
create table public.ssong_badge_featured (
  user_id uuid primary key references auth.users (id) on delete cascade,
  badge_key text,
  updated_at timestamptz not null default now(),
  constraint ssong_badge_featured_earned_fkey
    foreign key (user_id, badge_key) references public.ssong_user_badges (user_id, badge_key) on delete cascade
);

-- 4) RLS 와 권한: 두 테이블 모두 정책 없음 + 권한 회수 → 클라이언트 직접 접근 불가 (RPC 안에서만 사용)
alter table public.ssong_user_badges enable row level security;
alter table public.ssong_badge_featured enable row level security;

revoke all on table public.ssong_user_badges from anon, authenticated;
revoke all on table public.ssong_badge_featured from anon, authenticated;

-- 5) 출석일 목록 (내부용, 단일 출처): 연속 출석(ssong_streak)과 배지의 최장 연속이 같이 쓴다.
--    정의는 20261225000000 의 ssong_streak 안에 있던 것과 같다:
--    단어 세트 보너스 기록 / 말하기 세트 제출 / 문장 만들기·문장 퀴즈(학습·복습)·철자 쓰기 세트 완료 마감 (KST 날짜, p_now 이전)
create function public.ssong_attendance_days(p_user_id uuid, p_now timestamptz)
returns table (day date)
language sql
stable
security definer
set search_path = ''
as $$
  select (e.created_at at time zone 'Asia/Seoul')::date as day
    from public.ssong_xp_events e
   where e.user_id = p_user_id
     and e.kind = 'set_bonus'
     and e.created_at <= p_now
  union
  select (s.submitted_at at time zone 'Asia/Seoul')::date
    from public.ssong_speaking_sessions s
   where s.user_id = p_user_id
     and s.status = 'submitted'
     and s.submitted_at <= p_now
  union
  select (b.submitted_at at time zone 'Asia/Seoul')::date
    from public.ssong_build_sessions b
   where b.user_id = p_user_id
     and b.status = 'submitted'
     and b.completed
     and b.submitted_at <= p_now
  union
  select (q.submitted_at at time zone 'Asia/Seoul')::date
    from public.ssong_squiz_sessions q
   where q.user_id = p_user_id
     and q.status = 'submitted'
     and q.completed
     and q.submitted_at <= p_now
  union
  select (p.submitted_at at time zone 'Asia/Seoul')::date
    from public.ssong_spell_sessions p
   where p.user_id = p_user_id
     and p.status = 'submitted'
     and p.completed
     and p.submitted_at <= p_now
$$;

revoke execute on function public.ssong_attendance_days(uuid, timestamptz) from public, anon, authenticated;

-- 6) 연속 출석 (내부용, 기존 함수 교체: 인자·반환형 동일. 바탕 = 20261225000000 의 정의)
-- 바뀐 점: 출석일 목록(days)을 ssong_attendance_days 에서 읽는다. 목록의 정의와 계산(기준일·섬 나누기)은 그대로다.
create or replace function public.ssong_streak(p_user_id uuid, p_now timestamptz)
returns table (streak int, attended_today boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with days as (
    select a.day from public.ssong_attendance_days(p_user_id, p_now) a
  ),
  base as (
    select (p_now at time zone 'Asia/Seoul')::date as today,
           exists (select 1 from days where day = (p_now at time zone 'Asia/Seoul')::date) as today_done
  ),
  anchor as (
    select case when b.today_done then b.today else b.today - 1 end as day, b.today_done from base b
  ),
  islands as (
    select d.day, d.day + (row_number() over (order by d.day desc))::int as grp
      from days d, anchor a
     where d.day <= a.day
  )
  select (select count(*)::int from islands i, anchor a where i.grp = a.day + 1),
         (select a.today_done from anchor a)
$$;

revoke execute on function public.ssong_streak(uuid, timestamptz) from public, anon, authenticated;

-- 7) 배지 조건 평가 (내부용, 교체 단위): 28개 배지 각각의 진행도와 달성 시각. 쓰기 없음.
-- 결과 열: badge_key, current(진행 값, 개수 기준이 아니면 null), target(목표, 개수 기준이 아니면 null),
--          achieved_at(달성했으면 달성 시각, 아니면 null)
-- p_today_done: 오늘의 학습 4/4 여부(부르는 쪽이 ssong_get_today_progress 로 판정해 넘긴다. 과거 날짜는 복원하지 않는다)
-- 세는 단위(모두 본인 기록만, p_now 이전):
--   word_set     : 새 단어 학습 세트 마감(ssong_study_sessions kind 'new', submitted_at 있음)
--   word_learned : 학습한 단어 = ssong_user_words 에 행이 있는 단어. 시각은 그 단어의 첫 학습 기록 시각
--   word_box5    : 지금 상자 5 인 단어 (도달 시각을 기록하지 않으므로 시각 없음 → 동기화 시각)
--   squiz_set    : 문장 퀴즈 세트 완료(kind 'quiz', 모든 문항 답하고 마감) / sreview_set: 문장 복습 세트 완료(kind 'review')
--   speak_pass   : 말하기 통과 문장 수(ssong_speaking_results.passed — 음성 인식 70점 이상 또는 자기 평가 통과)
--   speak_set    : 말하기 세트 제출(올라운더용, 출석과 같은 기준)
--   build_set / spell_set : 문장 만들기 / 철자 쓰기 세트 완료(모든 문항 답하고 마감)
--   perfect_set  : 만점 세트 = 위 단어 학습(new)·문장 퀴즈(quiz)·문장 만들기·철자 쓰기 세트 중 문항이 있고 모두 정답인 세트
--   friend       : 지금 친구 수(지운 친구는 세지 않지만, 이미 얻은 배지는 기록이 남아 유지된다)
--   streak_*     : 출석 기록(ssong_attendance_days) 전체에서의 최장 연속 일수. 시각 = N일째가 된 날 0시(KST)
--   week_*       : 어느 한 주(월 0시 KST 시작)라도 그 주 XP 합이 N 이상. 시각 = 주 안 누적이 N 을 넘긴 XP 기록 시각
--   all_rounder  : 단어 학습·문장 퀴즈·말하기·문장 만들기·철자 쓰기를 각각 1세트 이상(위 기준). 시각 = 다섯 번째로 채운 때
create function public.ssong_badge_eval(p_user_id uuid, p_now timestamptz, p_today_done boolean)
returns table (badge_key text, current int, target int, achieved_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with ev as (
    select 'word_set'::text as src, t.submitted_at as t
      from public.ssong_study_sessions t
     where t.user_id = p_user_id and t.kind = 'new' and t.submitted_at <= p_now
    union all
    select 'word_learned', (
             select min(l.answered_at)
               from public.ssong_study_logs l
              where l.user_id = p_user_id and l.word_id = uw.word_id
           )
      from public.ssong_user_words uw
     where uw.user_id = p_user_id
    union all
    select 'word_box5', null::timestamptz
      from public.ssong_user_words uw
     where uw.user_id = p_user_id and uw.box = 5
    union all
    select case when q.kind = 'quiz' then 'squiz_set' else 'sreview_set' end, q.submitted_at
      from public.ssong_squiz_sessions q
     where q.user_id = p_user_id and q.status = 'submitted' and q.completed and q.submitted_at <= p_now
    union all
    select 'speak_pass', r.created_at
      from public.ssong_speaking_results r
     where r.user_id = p_user_id and r.passed and r.created_at <= p_now
    union all
    select 'speak_set', s.submitted_at
      from public.ssong_speaking_sessions s
     where s.user_id = p_user_id and s.status = 'submitted' and s.submitted_at <= p_now
    union all
    select 'build_set', b.submitted_at
      from public.ssong_build_sessions b
     where b.user_id = p_user_id and b.status = 'submitted' and b.completed and b.submitted_at <= p_now
    union all
    select 'spell_set', p.submitted_at
      from public.ssong_spell_sessions p
     where p.user_id = p_user_id and p.status = 'submitted' and p.completed and p.submitted_at <= p_now
    union all
    select 'perfect_set', t.submitted_at
      from public.ssong_study_sessions t
     where t.user_id = p_user_id and t.kind = 'new' and t.submitted_at <= p_now
       and exists (select 1 from public.ssong_study_logs l where l.session_id = t.id)
       and not exists (select 1 from public.ssong_study_logs l where l.session_id = t.id and not l.is_correct)
    union all
    select 'perfect_set', q.submitted_at
      from public.ssong_squiz_sessions q
     where q.user_id = p_user_id and q.kind = 'quiz' and q.status = 'submitted' and q.completed
       and q.submitted_at <= p_now
       and exists (select 1 from public.ssong_squiz_results r where r.session_id = q.id)
       and not exists (select 1 from public.ssong_squiz_results r where r.session_id = q.id and not r.correct)
    union all
    select 'perfect_set', b.submitted_at
      from public.ssong_build_sessions b
     where b.user_id = p_user_id and b.status = 'submitted' and b.completed and b.submitted_at <= p_now
       and exists (select 1 from public.ssong_build_results r where r.session_id = b.id)
       and not exists (select 1 from public.ssong_build_results r where r.session_id = b.id and not r.correct)
    union all
    select 'perfect_set', p.submitted_at
      from public.ssong_spell_sessions p
     where p.user_id = p_user_id and p.status = 'submitted' and p.completed and p.submitted_at <= p_now
       and exists (select 1 from public.ssong_spell_results r where r.session_id = p.id)
       and not exists (select 1 from public.ssong_spell_results r where r.session_id = p.id and not r.correct)
    union all
    select 'friend', f.created_at
      from public.ssong_friendships f
     where f.user_id = p_user_id
  ),
  ranked as (
    select e.src, e.t,
           row_number() over (partition by e.src order by e.t asc nulls last) as rn,
           count(*) over (partition by e.src) as cnt
      from ev e
  ),
  defs (badge_key, src, target) as (
    values
      ('word_first_set', 'word_set', 1),
      ('words_50', 'word_learned', 50),
      ('words_200', 'word_learned', 200),
      ('words_500', 'word_learned', 500),
      ('box5_10', 'word_box5', 10),
      ('box5_50', 'word_box5', 50),
      ('squiz_first', 'squiz_set', 1),
      ('squiz_10', 'squiz_set', 10),
      ('sreview_first', 'sreview_set', 1),
      ('speak_first', 'speak_pass', 1),
      ('speak_20', 'speak_pass', 20),
      ('build_first', 'build_set', 1),
      ('build_10', 'build_set', 10),
      ('spell_first', 'spell_set', 1),
      ('spell_10', 'spell_set', 10),
      ('perfect_1', 'perfect_set', 1),
      ('perfect_10', 'perfect_set', 10),
      ('friend_1', 'friend', 1),
      ('friend_5', 'friend', 5)
  ),
  counted as (
    select d.badge_key,
           coalesce((select max(r.cnt) from ranked r where r.src = d.src), 0)::int as current,
           d.target,
           (select coalesce(r.t, p_now) from ranked r where r.src = d.src and r.rn = d.target) as achieved_at
      from defs d
  ),
  -- 최장 연속: 연속한 날짜끼리 같은 묶음(grp)이 되게 나눈 뒤 묶음마다 시작일·길이
  att as (
    select a.day, a.day - (row_number() over (order by a.day))::int as grp
      from public.ssong_attendance_days(p_user_id, p_now) a
  ),
  runs as (
    select min(a.day) as first_day, count(*)::int as len from att a group by a.grp
  ),
  streaks (badge_key, target) as (
    values ('streak_3', 3), ('streak_7', 7), ('streak_14', 14), ('streak_30', 30), ('streak_100', 100)
  ),
  streak_rows as (
    select s.badge_key,
           coalesce((select max(r.len) from runs r), 0) as current,
           s.target,
           (select (min(r.first_day + (s.target - 1))::timestamp at time zone 'Asia/Seoul')
              from runs r where r.len >= s.target) as achieved_at
      from streaks s
  ),
  -- 주간 XP: 주마다 기록 순서대로 누적
  wk as (
    select e.created_at as t,
           sum(e.xp) over (partition by public.ssong_week_start(e.created_at) order by e.created_at, e.id) as run,
           sum(e.xp) over (partition by public.ssong_week_start(e.created_at)) as total
      from public.ssong_xp_events e
     where e.user_id = p_user_id and e.created_at <= p_now
  ),
  weeks (badge_key, target) as (
    values ('week_300', 300), ('week_1000', 1000)
  ),
  week_rows as (
    select w.badge_key,
           coalesce((select max(k.total) from wk k), 0)::int as current,
           w.target,
           (select min(k.t) from wk k where k.run >= w.target) as achieved_at
      from weeks w
  ),
  -- 올라운더: 다섯 활동 각각의 첫 세트 시각
  firsts as (
    select r.src, r.t from ranked r
     where r.rn = 1 and r.src in ('word_set', 'squiz_set', 'speak_set', 'build_set', 'spell_set')
  ),
  allround as (
    select 'all_rounder'::text as badge_key,
           (select count(*) from firsts)::int as current,
           5 as target,
           case when (select count(*) from firsts) = 5 then (select max(f.t) from firsts f) end as achieved_at
  ),
  merged as (
    select c.badge_key, c.current, c.target, c.achieved_at from counted c
    union all
    select s.badge_key, s.current, s.target, s.achieved_at from streak_rows s
    union all
    select w.badge_key, w.current, w.target, w.achieved_at from week_rows w
    union all
    select a.badge_key, a.current, a.target, a.achieved_at from allround a
    union all
    select 'today_all', null::int, null::int, case when coalesce(p_today_done, false) then p_now end
  )
  select m.badge_key, m.current, m.target,
         case when m.achieved_at is not null then least(m.achieved_at, p_now) end as achieved_at
    from merged m
    join unnest(public.ssong_badge_keys()) with ordinality as k (key, ord) on k.key = m.badge_key
   order by k.ord
$$;

revoke execute on function public.ssong_badge_eval(uuid, timestamptz, boolean) from public, anon, authenticated;

-- 8) 배지 동기화 RPC: 조건을 평가해 새로 달성한 배지를 기록하고, 이번에 새로 기록한 것만 돌려준다.
-- 결과: {status: ok, new: [{key, earned_at}]} (키 순서) | {status: not_authenticated | not_registered}
-- - 멱등: (user_id, badge_key) 기본 키 + on conflict do nothing. 여러 번(동시에) 불러도 한 배지는 한 번만 기록되고
--   한 호출만 그 배지를 new 로 돌려받는다.
-- - 처음 부르는 기존 사용자는 이미 달성한 배지를 한꺼번에 받는다(earned_at 은 ssong_badge_eval 의 달성 시각).
-- - 가볍게: 28개를 모두 얻었으면 평가하지 않는다. 오늘의 학습 4/4 는 아직 없을 때만 판정한다.
create function public.ssong_sync_badges()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_keys text[] := public.ssong_badge_keys();
  v_today boolean := false;
  v_new jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return jsonb_build_object('status', 'not_registered');
  end if;

  if (select count(*) from public.ssong_user_badges b where b.user_id = v_uid) >= cardinality(v_keys) then
    return jsonb_build_object('status', 'ok', 'new', '[]'::jsonb);
  end if;

  if not exists (
    select 1 from public.ssong_user_badges b where b.user_id = v_uid and b.badge_key = 'today_all'
  ) then
    v_today := coalesce((public.ssong_get_today_progress() ->> 'all_done')::boolean, false);
  end if;

  with ins as (
    insert into public.ssong_user_badges (user_id, badge_key, earned_at, created_at)
    select v_uid, e.badge_key, e.achieved_at, v_now
      from public.ssong_badge_eval(v_uid, v_now, v_today) e
     where e.achieved_at is not null
    on conflict (user_id, badge_key) do nothing
    returning badge_key, earned_at
  )
  select coalesce(
           jsonb_agg(jsonb_build_object('key', i.badge_key, 'earned_at', i.earned_at)
                     order by array_position(v_keys, i.badge_key)),
           '[]'::jsonb
         )
    into v_new
    from ins i;

  return jsonb_build_object('status', 'ok', 'new', v_new);
end;
$$;

-- 9) 내 배지 RPC: 28개 전체의 획득 여부와 진행도, 대표 배지.
-- 결과: {status: ok, total: 28, earned_count, featured: key | null,
--        badges: [{key, earned, earned_at(null), is_new, current(null), target(null)}]} (키 순서)
--     | {status: not_authenticated | not_registered}
-- - earned 는 획득 기록 기준이다(조건을 채웠어도 동기화 전이면 false. 화면은 동기화를 먼저 부른다).
-- - current·target 은 목표가 2 이상인 개수 기준 배지에만 넣는다(최장 연속·주간 XP·학습 단어 수 등). 나머지는 null.
-- - 쓰기 없음(오늘의 학습 4/4 는 여기서 판정하지 않는다).
create function public.ssong_get_my_badges()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return jsonb_build_object('status', 'not_registered');
  end if;

  return (
    with ev as (
      select e.badge_key, e.current, e.target
        from public.ssong_badge_eval(v_uid, v_now, false) e
    )
    select jsonb_build_object(
      'status', 'ok',
      'total', cardinality(public.ssong_badge_keys()),
      'earned_count', (select count(*) from public.ssong_user_badges b where b.user_id = v_uid),
      'featured', (select f.badge_key from public.ssong_badge_featured f where f.user_id = v_uid),
      'badges', (
        select jsonb_agg(
                 jsonb_build_object(
                   'key', k.key,
                   'earned', b.badge_key is not null,
                   'earned_at', b.earned_at,
                   'is_new', coalesce(not b.seen, false),
                   'current', case when e.target > 1 then e.current end,
                   'target', case when e.target > 1 then e.target end
                 )
                 order by k.ord
               )
          from unnest(public.ssong_badge_keys()) with ordinality as k (key, ord)
          left join ev e on e.badge_key = k.key
          left join public.ssong_user_badges b on b.user_id = v_uid and b.badge_key = k.key
      )
    )
  );
end;
$$;

-- 10) 대표 배지 설정 RPC: 획득한 배지만. null 이면 해제.
-- 결과: {status: ok, featured: key | null} | {status: invalid_badge | not_earned | not_authenticated | not_registered}
create function public.ssong_set_featured_badge(p_key text)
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
  if p_key is not null then
    if not (p_key = any (public.ssong_badge_keys())) then
      return jsonb_build_object('status', 'invalid_badge');
    end if;
    if not exists (
      select 1 from public.ssong_user_badges b where b.user_id = v_uid and b.badge_key = p_key
    ) then
      return jsonb_build_object('status', 'not_earned');
    end if;
  end if;

  insert into public.ssong_badge_featured as t (user_id, badge_key, updated_at)
  values (v_uid, p_key, now())
  on conflict (user_id) do update
     set badge_key = excluded.badge_key,
         updated_at = excluded.updated_at;

  return jsonb_build_object('status', 'ok', 'featured', p_key);
end;
$$;

-- 11) NEW 표시 해제 RPC: 내 획득 기록의 seen 을 모두 true 로. 이미 확인한 것은 그대로.
-- 결과: {status: ok, updated: 바뀐 개수} | {status: not_authenticated | not_registered}
create function public.ssong_mark_badges_seen()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return jsonb_build_object('status', 'not_registered');
  end if;

  update public.ssong_user_badges
     set seen = true
   where user_id = v_uid
     and not seen;
  get diagnostics v_count = row_count;

  return jsonb_build_object('status', 'ok', 'updated', v_count);
end;
$$;

-- 12) 주간 친구 랭킹 (내부용, 기존 함수 교체: 인자·반환형 동일. 바탕 = 20261218000000 의 정의)
-- 바뀐 점: entries 각 항목에 badge_key(대표 배지 키, 없으면 null) 추가. 그 밖의 키·값·정렬·대상은 그대로다.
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
                 'avatar_key', r.avatar_key,
                 'badge_key', (select fb.badge_key from public.ssong_badge_featured fb where fb.user_id = r.user_id)
               )
               order by r.rank
             )
        from ranked r
    ), '[]'::jsonb)
  )
$$;

revoke execute on function public.ssong_weekly_ranking(uuid, timestamptz) from public, anon, authenticated;

-- 13) 전체 랭킹 (내부용, 기존 함수 교체: 인자·반환형 동일. 바탕 = 20261218000000 의 정의)
-- 바뀐 점: entries 각 항목과 me 에 badge_key 추가. 목록은 여전히 공개 사용자만이라
--          비공개 사용자의 대표 배지는 다른 사람의 응답에 들어가지 않는다(me 의 badge_key 는 본인 것).
create or replace function public.ssong_global_ranking(p_user_id uuid, p_now timestamptz)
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
                 'is_me', t.user_id = p_user_id,
                 'badge_key', (select fb.badge_key from public.ssong_badge_featured fb where fb.user_id = t.user_id)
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
      'public', (select yes from mine_public),
      'badge_key', (select fb.badge_key from public.ssong_badge_featured fb where fb.user_id = p_user_id)
    )
  )
$$;

revoke execute on function public.ssong_global_ranking(uuid, timestamptz) from public, anon, authenticated;

-- 14) 실행 권한: 클라이언트용 RPC 는 로그인한 사용자(authenticated)만
revoke execute on function public.ssong_sync_badges() from public, anon;
grant execute on function public.ssong_sync_badges() to authenticated;
revoke execute on function public.ssong_get_my_badges() from public, anon;
grant execute on function public.ssong_get_my_badges() to authenticated;
revoke execute on function public.ssong_set_featured_badge(text) from public, anon;
grant execute on function public.ssong_set_featured_badge(text) to authenticated;
revoke execute on function public.ssong_mark_badges_seen() from public, anon;
grant execute on function public.ssong_mark_badges_seen() to authenticated;
