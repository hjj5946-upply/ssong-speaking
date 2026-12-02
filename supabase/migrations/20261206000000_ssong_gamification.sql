-- M3: XP + 연속 출석 + 주간 친구 랭킹
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / 정책 / 함수 / 권한과
-- ssong_ 테이블 데이터 INSERT(upsert) 만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. ssong_ 테이블 DELETE / UPDATE 도 없다.
-- 날짜 기준은 한국 시간(Asia/Seoul, UTC+9, 서머타임 없음). 주는 월요일 0시(KST)에 시작한다.
-- 다른 사용자에게 보이는 정보는 닉네임, 이번 주 XP, 연속 출석 일수뿐이다(user_id·이메일 등은 응답에 넣지 않는다).

-- 1) XP 값 (교체 단위): 정답 1개당 10XP + 세트 제출 보너스 20XP. 값을 바꿀 때 이 함수만 바꾼다.
create function public.ssong_xp_for(p_correct_count int)
returns table (correct_xp int, bonus_xp int)
language sql
immutable
set search_path = ''
as $$
  select greatest(coalesce(p_correct_count, 0), 0) * 10, 20
$$;

revoke execute on function public.ssong_xp_for(int) from public, anon, authenticated;

-- 2) XP 기록: 세션마다 종류별 한 행(정답 XP, 세트 보너스). 0XP 는 기록하지 않는다.
--    (session_id, kind) 유니크 → 같은 세션을 다시 제출하거나 채우기를 다시 돌려도 중복되지 않는다.
create table public.ssong_xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null references public.ssong_study_sessions (id) on delete cascade,
  kind text not null
    constraint ssong_xp_events_kind_check check (kind in ('correct', 'set_bonus')),
  xp int not null
    constraint ssong_xp_events_xp_check check (xp > 0),
  created_at timestamptz not null default now(),
  constraint ssong_xp_events_session_kind_key unique (session_id, kind)
);

create index ssong_xp_events_user_time_idx on public.ssong_xp_events (user_id, created_at);

-- 3) 친구 코드: 사용자당 1개, 8자(0/O/1/I/L 제외한 대문자·숫자 31종)
create table public.ssong_friend_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null
    constraint ssong_friend_codes_code_key unique
    constraint ssong_friend_codes_code_format check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
  created_at timestamptz not null default now()
);

-- 4) 친구 관계: 양방향 두 행 (A→B, B→A). 자기 자신·중복 불가
create table public.ssong_friendships (
  user_id uuid not null references auth.users (id) on delete cascade,
  friend_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  constraint ssong_friendships_not_self check (user_id <> friend_id)
);

create index ssong_friendships_friend_idx on public.ssong_friendships (friend_id);

-- 5) 친구 코드 입력 실패 횟수 (무차별 대입 방지): 사용자당 한 행, 1시간 고정 구간.
--    구간 시작부터 1시간 안에 실패 10회면 구간이 끝날 때까지 too_many_attempts.
create table public.ssong_friend_code_failures (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_started_at timestamptz not null,
  failures int not null
    constraint ssong_friend_code_failures_failures_check check (failures >= 0)
);

-- 6) RLS 와 권한
alter table public.ssong_xp_events enable row level security;
alter table public.ssong_friend_codes enable row level security;
alter table public.ssong_friendships enable row level security;
alter table public.ssong_friend_code_failures enable row level security;

create policy ssong_xp_events_select_own
  on public.ssong_xp_events
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy ssong_friend_codes_select_own
  on public.ssong_friend_codes
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy ssong_friendships_select_own
  on public.ssong_friendships
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- 실패 횟수: 정책 없음 → 클라이언트 접근 불가 (RPC 안에서만 사용)

revoke all on table public.ssong_xp_events from anon, authenticated;
revoke all on table public.ssong_friend_codes from anon, authenticated;
revoke all on table public.ssong_friendships from anon, authenticated;
revoke all on table public.ssong_friend_code_failures from anon, authenticated;
grant select on table public.ssong_xp_events to authenticated;
grant select on table public.ssong_friend_codes to authenticated;
grant select on table public.ssong_friendships to authenticated;

-- 7) 주 시작 (내부용): p_now 가 속한 주의 월요일 0시(KST)
create function public.ssong_week_start(p_now timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select date_trunc('week', p_now at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
$$;

revoke execute on function public.ssong_week_start(timestamptz) from public, anon, authenticated;

-- 8) 연속 출석 (내부용): 출석 = 그 한국 날짜에 세트(새 단어·복습)를 1개 이상 제출(= 세트 보너스 XP 기록).
-- 기준일: 오늘 출석했으면 오늘, 아니면 어제(오늘 아직 안 했어도 어제까지 이어졌으면 끊긴 것으로 보지 않는다).
-- streak = 기준일에서 거꾸로 하루도 빠짐없이 출석한 날 수. 기준일에 출석이 없으면 0.
create function public.ssong_streak(p_user_id uuid, p_now timestamptz)
returns table (streak int, attended_today boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with days as (
    select distinct (e.created_at at time zone 'Asia/Seoul')::date as day
      from public.ssong_xp_events e
     where e.user_id = p_user_id
       and e.kind = 'set_bonus'
       and e.created_at <= p_now
  ),
  base as (
    select (p_now at time zone 'Asia/Seoul')::date as today,
           exists (select 1 from days where day = (p_now at time zone 'Asia/Seoul')::date) as today_done
  ),
  anchor as (
    select case when b.today_done then b.today else b.today - 1 end as day, b.today_done from base b
  ),
  -- 내림차순으로 이어진 날짜는 day + 순번이 같다 (기준일의 묶음 = 기준일 + 1)
  islands as (
    select d.day, d.day + (row_number() over (order by d.day desc))::int as grp
      from days d, anchor a
     where d.day <= a.day
  )
  select (select count(*)::int from islands i, anchor a where i.grp = a.day + 1),
         (select a.today_done from anchor a)
$$;

revoke execute on function public.ssong_streak(uuid, timestamptz) from public, anon, authenticated;

-- 9) 친구 코드 만들기 (내부용): 없으면 만들고, 있으면 그대로 돌려준다.
--    난수는 gen_random_uuid()(강한 난수)의 바이트에서 버전 비트가 없는 8바이트를 쓴다.
create function public.ssong_ensure_friend_code(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
  v_bytes bytea;
  v_try int := 0;
begin
  select c.code into v_code from public.ssong_friend_codes c where c.user_id = p_user_id;
  if v_code is not null then
    return v_code;
  end if;

  loop
    v_try := v_try + 1;
    v_bytes := uuid_send(gen_random_uuid());
    select string_agg(substr(v_alphabet, get_byte(v_bytes, i) % 31 + 1, 1), '' order by i) into v_code
      from unnest(array[0, 1, 2, 3, 4, 5, 10, 11]) as i;
    begin
      insert into public.ssong_friend_codes (user_id, code) values (p_user_id, v_code);
      return v_code;
    exception
      when unique_violation then
        -- 같은 사용자가 동시에 만든 경우: 먼저 만든 코드를 돌려준다
        select c.code into v_code from public.ssong_friend_codes c where c.user_id = p_user_id;
        if v_code is not null then
          return v_code;
        end if;
        -- 다른 사용자와 코드가 겹친 경우: 다시 뽑는다
        if v_try >= 10 then
          raise exception 'ssong_ensure_friend_code: 코드 생성 실패';
        end if;
    end;
  end loop;
end;
$$;

revoke execute on function public.ssong_ensure_friend_code(uuid) from public, anon, authenticated;

-- 10) 제출 결과 (내부용, 기존 함수 교체: 인자·반환형 동일)
-- 바뀐 점: 이 세션으로 얻은 XP 를 필드로 추가한다 → xp_correct, xp_bonus, xp_total (ssong_xp_events 기준)
-- 이미 제출된 세션(already_submitted)도 저장된 XP 를 그대로 보여 준다. 나머지 필드는 M2 와 같다.
create or replace function public.ssong_session_result(p_session_id uuid, p_status text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', p_status,
    'kind', s.kind,
    'session_id', s.id,
    'total', r.total,
    'correct', r.correct,
    'results', r.results,
    'xp_correct', x.xp_correct,
    'xp_bonus', x.xp_bonus,
    'xp_total', x.xp_correct + x.xp_bonus
  )
  from public.ssong_study_sessions s
  cross join lateral (
    select
      count(l.id) as total,
      count(l.id) filter (where l.is_correct) as correct,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'word_id', w.id,
            'word', w.word,
            'meaning', w.meaning_ko,
            'choice', l.choice,
            'answer', (q.item ->> 'answer')::int,
            'is_correct', l.is_correct,
            'box', uw.box,
            'due_at', uw.due_at
          )
          order by q.ord
        ) filter (where l.id is not null),
        '[]'::jsonb
      ) as results
    from jsonb_array_elements(coalesce(s.quiz, '[]'::jsonb)) with ordinality as q (item, ord)
    join public.ssong_words w on w.id = (q.item ->> 'word_id')::uuid
    left join public.ssong_study_logs l on l.session_id = s.id and l.word_id = w.id
    left join public.ssong_user_words uw on uw.user_id = s.user_id and uw.word_id = w.id
  ) r
  cross join lateral (
    select
      coalesce(sum(e.xp) filter (where e.kind = 'correct'), 0)::int as xp_correct,
      coalesce(sum(e.xp) filter (where e.kind = 'set_bonus'), 0)::int as xp_bonus
    from public.ssong_xp_events e
    where e.session_id = s.id
  ) x
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_session_result(uuid, text) from public, anon, authenticated;

-- 11) 답안 제출 RPC (기존 함수 교체: 인자 (uuid, jsonb)·반환형 jsonb 동일)
-- 바뀐 점: 새로 저장할 때 서버 판정 결과로 XP 기록(정답 XP·세트 보너스)을 만든다. 응답에 xp_* 필드가 더해진다.
-- 이미 제출된 세션은 지금처럼 기록을 다시 쓰지 않으므로 XP 도 다시 쌓이지 않는다(유니크 제약으로 이중 방어).
create or replace function public.ssong_submit_answers(p_session_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.ssong_study_sessions%rowtype;
  v_total int;
  v_correct int;
  v_now timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;

  if p_session_id is null then
    return jsonb_build_object('status', 'invalid_answers');
  end if;

  -- 같은 세션 동시 제출을 막기 위해 행 잠금
  select * into v_session
    from public.ssong_study_sessions s
   where s.id = p_session_id
     and s.user_id = v_uid
   for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_session.submitted_at is not null then
    return public.ssong_session_result(p_session_id, 'already_submitted');
  end if;
  if v_session.quiz is null then
    return jsonb_build_object('status', 'expired');
  end if;

  if p_answers is null or jsonb_typeof(p_answers) <> 'array' then
    return jsonb_build_object('status', 'invalid_answers');
  end if;

  -- 원소 형식: {word_id: uuid 문자열, choice: 0 이상 정수}
  if exists (
    select 1
      from jsonb_array_elements(p_answers) e
     where jsonb_typeof(e) <> 'object'
        or jsonb_typeof(e -> 'word_id') is distinct from 'string'
        or (e ->> 'word_id') !~ '^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$'
        or jsonb_typeof(e -> 'choice') is distinct from 'number'
        or (e ->> 'choice') !~ '^[0-9]{1,2}$'
  ) then
    return jsonb_build_object('status', 'invalid_answers');
  end if;

  -- 세션 문제와 정확히 같은 집합인지 (개수, 중복, 다른 단어) + 보기 번호가 그 문제의 보기 안인지
  v_total := jsonb_array_length(v_session.quiz);
  if jsonb_array_length(p_answers) <> v_total
     or (select count(distinct (e ->> 'word_id')::uuid) from jsonb_array_elements(p_answers) e) <> v_total
     or exists (
       select 1
         from jsonb_array_elements(p_answers) e
         left join jsonb_array_elements(v_session.quiz) q
           on (q ->> 'word_id')::uuid = (e ->> 'word_id')::uuid
        where q is null
           or (e ->> 'choice')::int >= jsonb_array_length(q -> 'choices')
     ) then
    return jsonb_build_object('status', 'invalid_answers');
  end if;

  -- 서버 판정 → 학습 기록
  insert into public.ssong_study_logs (user_id, word_id, session_id, quiz_type, is_correct, choice, answered_at)
  select v_uid,
         (e ->> 'word_id')::uuid,
         p_session_id,
         'meaning_choice',
         (e ->> 'choice')::int = (q ->> 'answer')::int,
         (e ->> 'choice')::smallint,
         v_now
    from jsonb_array_elements(p_answers) e
    join jsonb_array_elements(v_session.quiz) q
      on (q ->> 'word_id')::uuid = (e ->> 'word_id')::uuid;

  -- 복습 상태: 같은 사용자의 다른 제출과 겹치지 않게 기존 행을 잠근 뒤 간격 계산(ssong_srs_next)
  perform 1
     from public.ssong_user_words uw
    where uw.user_id = v_uid
      and uw.word_id = any (v_session.word_ids)
      for update;

  insert into public.ssong_user_words as t
         (user_id, word_id, box, due_at, correct_count, wrong_count, last_answered_at)
  select v_uid,
         l.word_id,
         n.box,
         n.due_at,
         case when l.is_correct then 1 else 0 end,
         case when l.is_correct then 0 else 1 end,
         v_now
    from public.ssong_study_logs l
    left join public.ssong_user_words cur on cur.user_id = v_uid and cur.word_id = l.word_id
   cross join lateral public.ssong_srs_next(coalesce(cur.box, 0), l.is_correct, v_now) n
   where l.session_id = p_session_id
  on conflict (user_id, word_id) do update
     set box = excluded.box,
         due_at = excluded.due_at,
         correct_count = t.correct_count + excluded.correct_count,
         wrong_count = t.wrong_count + excluded.wrong_count,
         last_answered_at = excluded.last_answered_at;

  -- XP: 서버 판정한 정답 수로 계산(ssong_xp_for). 0XP 행은 만들지 않는다.
  select count(*) filter (where l.is_correct) into v_correct
    from public.ssong_study_logs l
   where l.session_id = p_session_id;

  insert into public.ssong_xp_events (user_id, session_id, kind, xp, created_at)
  select v_uid, p_session_id, k.kind, k.xp, v_now
    from public.ssong_xp_for(v_correct) x
   cross join lateral (values ('correct', x.correct_xp), ('set_bonus', x.bonus_xp)) as k (kind, xp)
   where k.xp > 0
  on conflict (session_id, kind) do nothing;

  update public.ssong_study_sessions
     set submitted_at = v_now
   where id = p_session_id;

  return public.ssong_session_result(p_session_id, 'ok');
end;
$$;

-- 12) 내 친구 코드 RPC: 없으면 만든다.
-- 결과: {status: ok, code} | {status: not_authenticated | not_registered}
create function public.ssong_get_friend_code()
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
  return jsonb_build_object('status', 'ok', 'code', public.ssong_ensure_friend_code(v_uid));
end;
$$;

-- 13) 친구 추가 RPC: 상대 코드를 입력하면 바로 양방향 친구가 된다(요청·수락 없음).
-- 결과 status: ok(+ nickname) | invalid_code | self | already_friends | not_authenticated | not_registered | too_many_attempts
-- - 코드 정규화: 앞뒤 공백 제거 → 대문자 → 하이픈·공백 제거
-- - 실패 횟수: invalid_code 만 센다. 1시간 구간 안에 10회 실패하면 그 구간이 끝날 때까지 too_many_attempts
create function public.ssong_add_friend(p_code text)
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

  if exists (select 1 from public.ssong_friendships f where f.user_id = v_uid and f.friend_id = v_friend) then
    return jsonb_build_object('status', 'already_friends');
  end if;

  insert into public.ssong_friendships (user_id, friend_id, created_at)
  values (v_uid, v_friend, v_now), (v_friend, v_uid, v_now)
  on conflict (user_id, friend_id) do nothing;

  select p.nickname into v_nickname from public.ssong_profiles p where p.user_id = v_friend;
  return jsonb_build_object('status', 'ok', 'nickname', v_nickname);
end;
$$;

-- 14) 주간 랭킹 (내부용): 나와 친구들, 이번 주(월 0시 KST ~ p_now) XP
-- 정렬: XP 많은 순 → 이번 주 마지막 XP 를 먼저 달성한 사람 → 닉네임(대소문자 무시)
-- 응답에는 닉네임·XP·연속 출석·순위·본인 여부만 넣는다(user_id 없음)
create function public.ssong_weekly_ranking(p_user_id uuid, p_now timestamptz)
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

revoke execute on function public.ssong_weekly_ranking(uuid, timestamptz) from public, anon, authenticated;

-- 15) 주간 랭킹 RPC
-- 결과: {status: ok, week_start, friend_count, entries: [{rank, nickname, xp, streak, is_me}]}
--     | {status: not_authenticated | not_registered}
create function public.ssong_get_weekly_ranking()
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
  return public.ssong_weekly_ranking(v_uid, now());
end;
$$;

-- 16) 홈 대시보드 집계 RPC (기존 함수 교체: 인자·반환형 동일)
-- 바뀐 점: today_xp(오늘 KST), week_xp(이번 주 월 0시 KST 이후), streak, attended_today 필드 추가. 나머지는 M2 와 같다.
create or replace function public.ssong_get_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_lang text;
  v_today date;
  v_grass_start date;
  v_streak int;
  v_attended boolean;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;

  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return jsonb_build_object('status', 'not_registered');
  end if;

  select coalesce((select s.lang from public.ssong_user_settings s where s.user_id = v_uid), 'en') into v_lang;
  v_today := (v_now at time zone 'Asia/Seoul')::date;
  v_grass_start := v_today - (extract(isodow from v_today)::int - 1) - 77;
  select st.streak, st.attended_today into v_streak, v_attended from public.ssong_streak(v_uid, v_now) st;

  return jsonb_build_object(
    'status', 'ok',
    'lang', v_lang,
    'today', v_today,
    'today_words', (
      select count(distinct l.word_id)
        from public.ssong_study_logs l
       where l.user_id = v_uid
         and l.answered_at >= (v_today::timestamp at time zone 'Asia/Seoul')
    ),
    'review_due', (
      select count(*)
        from public.ssong_user_words uw
        join public.ssong_words w on w.id = uw.word_id
       where uw.user_id = v_uid
         and w.lang = v_lang
         and uw.due_at <= v_now
    ),
    'learned_words', (
      select count(*)
        from public.ssong_user_words uw
        join public.ssong_words w on w.id = uw.word_id
       where uw.user_id = v_uid
         and w.lang = v_lang
    ),
    'levels', (
      select jsonb_agg(
               jsonb_build_object(
                 'level', lv,
                 'learned', (
                   select count(*)
                     from public.ssong_user_words uw
                     join public.ssong_words w on w.id = uw.word_id
                    where uw.user_id = v_uid
                      and w.lang = v_lang
                      and w.level = lv
                 ),
                 'total', (
                   select count(*) from public.ssong_words w where w.lang = v_lang and w.level = lv
                 )
               )
               order by lv
             )
        from generate_series(0, 5) as lv
    ),
    'grass_start', v_grass_start,
    'grass', (
      select coalesce(jsonb_agg(jsonb_build_object('date', g.d, 'count', g.c) order by g.d), '[]'::jsonb)
        from (
          select (l.answered_at at time zone 'Asia/Seoul')::date as d, count(distinct l.word_id) as c
            from public.ssong_study_logs l
           where l.user_id = v_uid
             and l.answered_at >= (v_grass_start::timestamp at time zone 'Asia/Seoul')
           group by 1
        ) g
    ),
    'today_xp', (
      select coalesce(sum(e.xp), 0)::int
        from public.ssong_xp_events e
       where e.user_id = v_uid
         and e.created_at >= (v_today::timestamp at time zone 'Asia/Seoul')
    ),
    'week_xp', (
      select coalesce(sum(e.xp), 0)::int
        from public.ssong_xp_events e
       where e.user_id = v_uid
         and e.created_at >= public.ssong_week_start(v_now)
    ),
    'streak', v_streak,
    'attended_today', v_attended
  );
end;
$$;

-- 17) 실행 권한: 클라이언트용 RPC 는 로그인한 사용자(authenticated)만
-- (create or replace 한 함수는 기존 권한이 유지된다. 확인 차원에서 다시 적는다)
revoke execute on function public.ssong_submit_answers(uuid, jsonb) from public, anon;
grant execute on function public.ssong_submit_answers(uuid, jsonb) to authenticated;
revoke execute on function public.ssong_get_dashboard() from public, anon;
grant execute on function public.ssong_get_dashboard() to authenticated;
revoke execute on function public.ssong_get_friend_code() from public, anon;
grant execute on function public.ssong_get_friend_code() to authenticated;
revoke execute on function public.ssong_add_friend(text) from public, anon;
grant execute on function public.ssong_add_friend(text) to authenticated;
revoke execute on function public.ssong_get_weekly_ranking() from public, anon;
grant execute on function public.ssong_get_weekly_ranking() to authenticated;

-- 18) 기존 학습 기록으로 XP 채우기 (ssong_xp_events INSERT 만, 멱등)
-- 제출된 세션마다 정답 수(학습 기록 기준)로 ssong_xp_for 를 계산하고, 시각은 세션 제출 시각.
-- (session_id, kind) 유니크 + on conflict do nothing 이라 다시 실행해도 늘지 않는다. 기존 기록은 바꾸지 않는다.
insert into public.ssong_xp_events (user_id, session_id, kind, xp, created_at)
select s.user_id, s.id, k.kind, k.xp, s.submitted_at
  from public.ssong_study_sessions s
 cross join lateral (
   select count(*) filter (where l.is_correct)::int as correct
     from public.ssong_study_logs l
    where l.session_id = s.id
 ) c
 cross join lateral public.ssong_xp_for(c.correct) x
 cross join lateral (values ('correct', x.correct_xp), ('set_bonus', x.bonus_xp)) as k (kind, xp)
 where s.submitted_at is not null
   and k.xp > 0
on conflict (session_id, kind) do nothing;
