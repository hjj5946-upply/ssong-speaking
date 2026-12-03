-- M6-A: 문장 만들기 (단어 순서 맞추기)
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / ALTER / 정책 / 함수 / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. ssong_ 테이블 데이터 INSERT / UPDATE / DELETE 도 없다.
-- 문장은 말하기(M4)의 ssong_sentences 를 그대로 쓴다(새 콘텐츠 없음, SRS 에 넣지 않음).
-- 바뀌지 않는 것: 단어 학습·복습·말하기의 선정·판정·XP, 주간 랭킹 함수, 친구 기능, ssong_build_quiz.
-- 기존 함수 중 교체하는 것(인자·반환형·응답 필드 모양 동일):
--   ssong_streak      : 출석 = 단어 세트 보너스 기록 또는 말하기 세트 제출 "또는" 문장 만들기 세트 완료 마감
--   ssong_get_dashboard: 잔디 칸 숫자 = 단어 수 + 말하기 문장 수 + 문장 만들기로 답한 문장 수
-- 정답 문장·정답 순서는 답하기 전에는 어떤 응답에도 넣지 않는다(세션 테이블은 RPC 전용).
-- 날짜 기준은 한국 시간(Asia/Seoul). 문장 만들기 XP 하루 상한도 한국 날짜 기준이며 말하기 상한과 따로 센다.

-- 1) 문장 만들기 세션: 서버가 고른 문장과 섞은 조각(정답 포함). RPC 안에서만 쓴다.
--    items: [{"sentence_id": uuid, "sentence": 정답 문장, "translation": 번역,
--             "tokens": 정답 순서의 조각 텍스트 배열, "perm": 조각 id(1..n) → tokens 위치(1..n)}]
--    조각 id k 의 텍스트 = tokens[perm[k]]. 화면에는 id 순서(= 섞인 순서)로 보여 준다.
--    completed: 마감 때 정한다. 모든 문항에 답했으면 true (세트 보너스·출석 조건)
create table public.ssong_build_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lang text not null,
  level smallint not null,
  purpose text not null,
  track text,
  filled_from_daily boolean not null default false,
  items jsonb not null,
  status text not null default 'started'
    constraint ssong_build_sessions_status_check check (status in ('started', 'submitted')),
  completed boolean,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  constraint ssong_build_sessions_submitted_check check ((status = 'submitted') = (submitted_at is not null)),
  constraint ssong_build_sessions_completed_check check ((status = 'submitted') = (completed is not null))
);

create index ssong_build_sessions_user_idx on public.ssong_build_sessions (user_id, created_at desc);

-- 2) 문항 결과: 문항당 한 행. 답한 문항은 답할 때, 답하지 않은 문항은 마감 때(answered = false, 오답) 만든다.
--    사용자가 고른 순서는 저장하지 않는다(정오만).
create table public.ssong_build_results (
  session_id uuid not null references public.ssong_build_sessions (id) on delete cascade,
  ord smallint not null,
  sentence_id uuid not null references public.ssong_sentences (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  answered boolean not null,
  correct boolean not null,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (session_id, ord),
  constraint ssong_build_results_answered_check check (answered = (answered_at is not null)),
  constraint ssong_build_results_correct_check check (answered or not correct)
);

create index ssong_build_results_user_sentence_idx on public.ssong_build_results (user_id, sentence_id);
create index ssong_build_results_user_time_idx on public.ssong_build_results (user_id, answered_at);

-- 3) XP 기록 확장: 문장 만들기 세션도 같은 표에 기록한다.
--    - 새 kind: 'build'(정답 XP), 'build_bonus'(세트 완료 보너스)
--    - build_session_id 에 넣고, 세션 id 세 가지(session_id / speaking_session_id / build_session_id) 중 정확히 하나만 채운다.
--    - 기존 행은 session_id 또는 speaking_session_id 하나만 있고 kind 가 기존 값이라 새 제약을 그대로 통과한다.
alter table public.ssong_xp_events
  add column build_session_id uuid references public.ssong_build_sessions (id) on delete cascade,
  drop constraint ssong_xp_events_kind_check,
  add constraint ssong_xp_events_kind_check
    check (kind in ('correct', 'set_bonus', 'speaking', 'speaking_bonus', 'build', 'build_bonus')),
  drop constraint ssong_xp_events_one_session_check,
  add constraint ssong_xp_events_one_session_check
    check (num_nonnulls(session_id, speaking_session_id, build_session_id) = 1),
  add constraint ssong_xp_events_build_kind_check
    check ((build_session_id is not null) = (kind in ('build', 'build_bonus'))),
  add constraint ssong_xp_events_build_session_kind_key unique (build_session_id, kind);

-- 4) RLS 와 권한
alter table public.ssong_build_sessions enable row level security;
alter table public.ssong_build_results enable row level security;

-- 세션: 정책 없음 + 권한 회수 → 클라이언트 접근 불가 (정답 포함, RPC 안에서만 사용)
-- 결과: 본인 행 조회만 (정오·응답 여부뿐)
create policy ssong_build_results_select_own
  on public.ssong_build_results
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.ssong_build_sessions from anon, authenticated;
revoke all on table public.ssong_build_results from anon, authenticated;
grant select on table public.ssong_build_results to authenticated;

-- 5) 문장 만들기 규칙 값 (교체 단위): 정답 XP, 세트 완료 보너스, 하루 상한, 세트 크기.
--    정답 10 / 보너스 20 은 단어 학습(ssong_xp_for)과 같은 값이다. 값을 바꿀 때 이 함수만 바꾼다.
create function public.ssong_build_rules()
returns table (correct_xp int, bonus_xp int, daily_cap int, set_size int)
language sql
immutable
set search_path = ''
as $$
  select 10, 20, 300, 10
$$;

revoke execute on function public.ssong_build_rules() from public, anon, authenticated;

-- 6) 조각 나누기 (교체 단위): 공백 기준. 구두점은 단어에 붙은 채 둔다 ("Hello, nice to meet you." → Hello, | nice | to | meet | you.)
create function public.ssong_build_tokens(p_sentence text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    (select array_agg(t.w order by t.ord)
       from unnest(regexp_split_to_array(btrim(coalesce(p_sentence, '')), '\s+')) with ordinality as t (w, ord)
      where t.w <> ''),
    '{}'::text[]
  )
$$;

revoke execute on function public.ssong_build_tokens(text) from public, anon, authenticated;

-- 7) 섞기: 조각 id(1..n) → 원래 위치(1..n) 순열. 서로 다른 조각 텍스트가 2개 이상이면
--    섞인 텍스트 순서가 원래 문장과 같지 않게 한다(같으면 한 칸 돌린다. 모두 같은 텍스트가 아니면 돌린 결과는 반드시 다르다).
create function public.ssong_build_shuffle(p_tokens text[])
returns int[]
language plpgsql
volatile
set search_path = ''
as $$
declare
  n int := coalesce(cardinality(p_tokens), 0);
  v int[];
begin
  if n = 0 then
    return '{}'::int[];
  end if;
  select array_agg(i order by random()) into v from generate_series(1, n) as i;
  if n > 1
     and (select count(distinct t) from unnest(p_tokens) as t) >= 2
     and (select array_agg(p_tokens[u.x] order by u.o) from unnest(v) with ordinality as u (x, o)) = p_tokens then
    v := v[2:n] || v[1];
  end if;
  return v;
end;
$$;

revoke execute on function public.ssong_build_shuffle(text[]) from public, anon, authenticated;

-- 8) 오늘(KST) 이미 받은 문장 만들기 XP (내부용). 말하기·단어 XP 는 세지 않는다.
create function public.ssong_build_xp_today(p_user_id uuid, p_now timestamptz)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(e.xp), 0)::int
    from public.ssong_xp_events e
   where e.user_id = p_user_id
     and e.kind in ('build', 'build_bonus')
     and e.created_at >= (((p_now at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul')
     and e.created_at <= p_now
$$;

revoke execute on function public.ssong_build_xp_today(uuid, timestamptz) from public, anon, authenticated;

-- 9) 시작 응답 (내부용). 답하지 않은 문항에는 정답 문장·정답 순서를 넣지 않는다.
-- {status: ok, session_id, resumed, lang, level, purpose, track, filled_from_daily, daily_cap, today_build_xp,
--  items: [{ord, translation, pieces: [{id, text}], answered}
--          + 답한 문항만 {correct, sentence}]}
create function public.ssong_build_payload(p_session_id uuid, p_resumed boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', 'ok',
    'session_id', s.id,
    'resumed', p_resumed,
    'lang', s.lang,
    'level', s.level,
    'purpose', s.purpose,
    'track', s.track,
    'filled_from_daily', s.filled_from_daily,
    'daily_cap', rules.daily_cap,
    'today_build_xp', public.ssong_build_xp_today(s.user_id, now()),
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'ord', q.ord,
            'translation', q.item ->> 'translation',
            'pieces', (
              select jsonb_agg(
                       jsonb_build_object('id', p.k, 'text', q.item -> 'tokens' ->> (p.v::int - 1))
                       order by p.k
                     )
                from jsonb_array_elements_text(q.item -> 'perm') with ordinality as p (v, k)
            ),
            'answered', coalesce(r.answered, false)
          )
          || case when r.answered
                  then jsonb_build_object('correct', r.correct, 'sentence', q.item ->> 'sentence')
                  else '{}'::jsonb
             end
          order by q.ord
        ),
        '[]'::jsonb
      )
      from jsonb_array_elements(s.items) with ordinality as q (item, ord)
      left join public.ssong_build_results r on r.session_id = s.id and r.ord = q.ord
    )
  )
  from public.ssong_build_sessions s
  cross join public.ssong_build_rules() rules
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_build_payload(uuid, boolean) from public, anon, authenticated;

-- 10) 답변 응답 (내부용). 답한 뒤에만 정답 문장을 알려 준다.
-- {status, session_id, ord, correct, sentence, translation}
create function public.ssong_build_answer_result(p_session_id uuid, p_ord int, p_status text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', p_status,
    'session_id', s.id,
    'ord', r.ord,
    'correct', r.correct,
    'sentence', s.items -> (r.ord - 1) ->> 'sentence',
    'translation', s.items -> (r.ord - 1) ->> 'translation'
  )
  from public.ssong_build_sessions s
  join public.ssong_build_results r on r.session_id = s.id and r.ord = p_ord
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_build_answer_result(uuid, int, text) from public, anon, authenticated;

-- 11) 마감 결과 (내부용). 이미 마감된 세션도 저장된 값으로 같은 모양을 돌려준다.
-- {status, session_id, total, correct, answered, completed,
--  results: [{ord, sentence_id, sentence, translation, answered, correct}],
--  xp_sentence, xp_bonus, xp_total, xp_full(상한 없이 받았을 값), capped, daily_cap, today_build_xp}
create function public.ssong_build_result(p_session_id uuid, p_status text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', p_status,
    'session_id', s.id,
    'total', r.total,
    'correct', r.correct,
    'answered', r.answered,
    'completed', coalesce(s.completed, false),
    'results', r.results,
    'xp_sentence', x.xp_sentence,
    'xp_bonus', x.xp_bonus,
    'xp_total', x.xp_sentence + x.xp_bonus,
    'xp_full', r.correct * rules.correct_xp + case when s.completed then rules.bonus_xp else 0 end,
    'capped', x.xp_sentence + x.xp_bonus
              < r.correct * rules.correct_xp + case when s.completed then rules.bonus_xp else 0 end,
    'daily_cap', rules.daily_cap,
    'today_build_xp', public.ssong_build_xp_today(s.user_id, now())
  )
  from public.ssong_build_sessions s
  cross join public.ssong_build_rules() rules
  cross join lateral (
    select
      count(br.ord)::int as total,
      count(br.ord) filter (where br.correct)::int as correct,
      count(br.ord) filter (where br.answered)::int as answered,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'ord', br.ord,
            'sentence_id', br.sentence_id,
            'sentence', s.items -> (br.ord - 1) ->> 'sentence',
            'translation', s.items -> (br.ord - 1) ->> 'translation',
            'answered', br.answered,
            'correct', br.correct
          )
          order by br.ord
        ) filter (where br.ord is not null),
        '[]'::jsonb
      ) as results
    from public.ssong_build_results br
    where br.session_id = s.id
  ) r
  cross join lateral (
    select
      coalesce(sum(e.xp) filter (where e.kind = 'build'), 0)::int as xp_sentence,
      coalesce(sum(e.xp) filter (where e.kind = 'build_bonus'), 0)::int as xp_bonus
    from public.ssong_xp_events e
    where e.build_session_id = s.id
  ) x
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_build_result(uuid, text) from public, anon, authenticated;

-- 12) 시작 RPC: 서버가 문장을 고르고 조각을 섞는다. 레벨·목적은 사용자 학습 설정(ssong_user_settings)을 따른다.
-- 결과 status: ok | not_authenticated | not_registered | no_settings | no_content
-- 선정 규칙은 말하기(ssong_start_speaking)와 같다:
-- - 한 세트 = ssong_build_rules().set_size(10) 문장
-- - 목적 트랙 문장 중 아직 문장 만들기로 답하지 않은 문장을 먼저, 그다음 답한 문장. 같은 묶음 안에서는 무작위
-- - 목적 트랙 문장이 세트보다 적으면 같은 레벨 daily 트랙으로 채우고 filled_from_daily = true (여기서도 미시도 우선)
-- - vocab 목적은 트랙 필터 없이 레벨 전체
-- - 설정 변경 뒤에 만든 12시간 이내 미마감 세션이 있으면 그 세션을 다시 돌려준다(resumed = true)
create function public.ssong_start_build()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_settings public.ssong_user_settings%rowtype;
  v_size int;
  v_track text;
  v_session_id uuid;
  v_ids uuid[];
  v_fill uuid[];
  v_filled boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;

  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return jsonb_build_object('status', 'not_registered');
  end if;

  select * into v_settings from public.ssong_user_settings where user_id = v_uid;
  if not found then
    return jsonb_build_object('status', 'no_settings');
  end if;

  -- 이어하기
  select s.id into v_session_id
    from public.ssong_build_sessions s
   where s.user_id = v_uid
     and s.status = 'started'
     and s.created_at > now() - interval '12 hours'
     and s.created_at >= v_settings.updated_at
   order by s.created_at desc
   limit 1;
  if v_session_id is not null then
    return public.ssong_build_payload(v_session_id, true);
  end if;

  select r.set_size into v_size from public.ssong_build_rules() r;
  v_track := case when v_settings.purpose = 'vocab' then null else v_settings.purpose end;

  select coalesce(array_agg(c.id order by c.rn), '{}'::uuid[]) into v_ids
    from (
      select s.id,
             row_number() over (
               order by exists (
                 select 1 from public.ssong_build_results r
                  where r.user_id = v_uid and r.sentence_id = s.id and r.answered
               ), random()
             ) as rn
        from public.ssong_sentences s
       where s.lang = v_settings.lang
         and s.level = v_settings.level
         and (v_track is null
              or exists (select 1 from public.ssong_sentence_tracks t where t.sentence_id = s.id and t.track = v_track))
    ) c
   where c.rn <= v_size;

  if cardinality(v_ids) < v_size and v_track is not null and v_track <> 'daily' then
    select coalesce(array_agg(c.id order by c.rn), '{}'::uuid[]) into v_fill
      from (
        select s.id,
               row_number() over (
                 order by exists (
                   select 1 from public.ssong_build_results r
                    where r.user_id = v_uid and r.sentence_id = s.id and r.answered
                 ), random()
               ) as rn
          from public.ssong_sentences s
         where s.lang = v_settings.lang
           and s.level = v_settings.level
           and exists (select 1 from public.ssong_sentence_tracks t where t.sentence_id = s.id and t.track = 'daily')
           and s.id <> all (v_ids)
      ) c
     where c.rn <= v_size - cardinality(v_ids);
    if cardinality(v_fill) > 0 then
      v_ids := v_ids || v_fill;
      v_filled := true;
    end if;
  end if;

  if cardinality(v_ids) = 0 then
    return jsonb_build_object(
      'status', 'no_content',
      'lang', v_settings.lang,
      'level', v_settings.level,
      'purpose', v_settings.purpose
    );
  end if;

  insert into public.ssong_build_sessions (user_id, lang, level, purpose, track, filled_from_daily, items)
  select v_uid, v_settings.lang, v_settings.level, v_settings.purpose, v_track, v_filled,
         jsonb_agg(
           jsonb_build_object(
             'sentence_id', s.id,
             'sentence', s.sentence,
             'translation', s.translation,
             'tokens', to_jsonb(t.tokens),
             'perm', to_jsonb(public.ssong_build_shuffle(t.tokens))
           )
           order by o.ord
         )
    from unnest(v_ids) with ordinality as o (id, ord)
    join public.ssong_sentences s on s.id = o.id
   cross join lateral (select public.ssong_build_tokens(s.sentence) as tokens) t
  returning id into v_session_id;

  return public.ssong_build_payload(v_session_id, false);
end;
$$;

-- 13) 답변 RPC: 문항 하나에 조각 id 순서만 받는다. 판정은 서버가 한다.
-- p_ord: 문항 번호(1..세트 크기), p_order: 조각 id(1..n)의 순열(1차원, null 없음, 각 1회)
-- 결과 status: ok | already_answered (+ ssong_build_answer_result 필드)
--            | not_authenticated | not_found | invalid_order | finished | expired
-- - 문항당 한 번만 답한다. 이미 답한 문항은 입력과 상관없이 첫 결과를 그대로 돌려준다(already_answered, 수정 불가).
-- - 순열이 아니면 invalid_order 이고 아무것도 저장하지 않는다.
-- - 판정: 고른 순서로 이은 문장과 정답 문장을 말하기 정규화(ssong_speaking_words: 소문자, 구두점·아포스트로피 제거)한
--   단어열이 같으면 정답. 같은 단어끼리 자리가 바뀌어도 단어열이 같으므로 정답이다.
-- - 마감된 세션의 남은 문항은 finished, 만든 지 12시간이 지난 세션은 expired(이어하기 기간과 같다).
create function public.ssong_answer_build(p_session_id uuid, p_ord int, p_order int[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.ssong_build_sessions%rowtype;
  v_item jsonb;
  v_n int;
  v_text text;
  v_correct boolean;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;

  if p_session_id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  -- 같은 세션의 동시 답변·마감과 겹치지 않게 행 잠금
  select * into v_session
    from public.ssong_build_sessions s
   where s.id = p_session_id
     and s.user_id = v_uid
   for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if p_ord is null or p_ord < 1 or p_ord > jsonb_array_length(v_session.items) then
    return jsonb_build_object('status', 'invalid_order');
  end if;

  if exists (
    select 1 from public.ssong_build_results r
     where r.session_id = p_session_id and r.ord = p_ord and r.answered
  ) then
    return public.ssong_build_answer_result(p_session_id, p_ord, 'already_answered');
  end if;

  if v_session.status = 'submitted' then
    return jsonb_build_object('status', 'finished');
  end if;
  if v_session.created_at <= now() - interval '12 hours' then
    return jsonb_build_object('status', 'expired');
  end if;

  v_item := v_session.items -> (p_ord - 1);
  v_n := jsonb_array_length(v_item -> 'perm');

  -- 조각 id 의 정확한 순열인지 (1차원, 개수, null, 범위, 중복)
  if p_order is null
     or array_ndims(p_order) is distinct from 1
     or cardinality(p_order) <> v_n
     or array_position(p_order, null) is not null
     or (select array_agg(x order by x) from unnest(p_order) as x)
        is distinct from (select array_agg(i order by i) from generate_series(1, v_n) as i) then
    return jsonb_build_object('status', 'invalid_order');
  end if;

  select string_agg(v_item -> 'tokens' ->> ((v_item -> 'perm' ->> (u.id - 1))::int - 1), ' ' order by u.o)
    into v_text
    from unnest(p_order) with ordinality as u (id, o);

  v_correct := public.ssong_speaking_words(v_text) = public.ssong_speaking_words(v_item ->> 'sentence');

  insert into public.ssong_build_results (session_id, ord, sentence_id, user_id, answered, correct, answered_at)
  values (p_session_id, p_ord, (v_item ->> 'sentence_id')::uuid, v_uid, true, v_correct, now());

  return public.ssong_build_answer_result(p_session_id, p_ord, 'ok');
end;
$$;

-- 14) 마감 RPC: 세트를 끝내고 XP 를 준다.
-- 결과 status: ok | already_finished (+ ssong_build_result 필드) | not_authenticated | not_found
-- - 멱등: 이미 마감된 세션은 저장된 결과를 그대로 돌려준다. XP 는 다시 쌓이지 않는다(유니크 제약으로 이중 방어).
-- - 답하지 않은 문항은 오답(answered = false)으로 기록한다.
-- - XP: 정답 1개당 10. 세트 완료 보너스 20 은 모든 문항에 답하고 마감했을 때(정오 무관) — 단어 학습과 같은 규칙
--   (단어 세트는 모든 문항에 답해야 제출되고, 제출하면 정답 수와 상관없이 보너스 20).
-- - 하루 상한 300 (KST, 문장 만들기 XP 만): 남은 한도 안에서 보너스 → 정답 XP 순으로 지급(ssong_speaking_award, 말하기와 같은 순서).
--   상한에 닿아 0 이면 XP 기록 행을 만들지 않는다.
create function public.ssong_finish_build(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.ssong_build_sessions%rowtype;
  v_rules record;
  v_now timestamptz := now();
  v_correct int;
  v_completed boolean;
  v_used int;
  v_award record;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;

  if p_session_id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_session
    from public.ssong_build_sessions s
   where s.id = p_session_id
     and s.user_id = v_uid
   for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_session.status = 'submitted' then
    return public.ssong_build_result(p_session_id, 'already_finished');
  end if;

  v_completed := (
    select count(*) from public.ssong_build_results r where r.session_id = p_session_id and r.answered
  ) = jsonb_array_length(v_session.items);

  -- 답하지 않은 문항 = 오답
  insert into public.ssong_build_results (session_id, ord, sentence_id, user_id, answered, correct, answered_at)
  select p_session_id, q.ord, (q.item ->> 'sentence_id')::uuid, v_uid, false, false, null
    from jsonb_array_elements(v_session.items) with ordinality as q (item, ord)
   where not exists (select 1 from public.ssong_build_results r where r.session_id = p_session_id and r.ord = q.ord);

  select * into v_rules from public.ssong_build_rules();
  select count(*) filter (where r.correct)::int into v_correct
    from public.ssong_build_results r
   where r.session_id = p_session_id;

  -- XP: 같은 사용자의 문장 만들기 마감끼리 하루 상한을 넘지 않게 프로필 행을 잠그고 계산한다
  perform 1 from public.ssong_profiles p where p.user_id = v_uid for update;

  v_used := public.ssong_build_xp_today(v_uid, v_now);
  select * into v_award
    from public.ssong_speaking_award(
      v_used,
      v_correct * v_rules.correct_xp,
      case when v_completed then v_rules.bonus_xp else 0 end,
      v_rules.daily_cap
    );

  insert into public.ssong_xp_events (user_id, build_session_id, kind, xp, created_at)
  select v_uid, p_session_id, k.kind, k.xp, v_now
    from (values ('build', v_award.sentence_xp), ('build_bonus', v_award.bonus_xp)) as k (kind, xp)
   where k.xp > 0
  on conflict (build_session_id, kind) do nothing;

  update public.ssong_build_sessions
     set status = 'submitted',
         completed = v_completed,
         submitted_at = v_now
   where id = p_session_id;

  return public.ssong_build_result(p_session_id, 'ok');
end;
$$;

-- 15) 연속 출석 (내부용, 기존 함수 교체: 인자·반환형 동일)
-- 바뀐 점: 출석일에 "문장 만들기 세트를 완료(모든 문항 답함)하고 마감한 날(KST)"을 더한다.
-- 단어(set_bonus 기록)·말하기(세트 제출)와 같이 세트를 끝까지 한 날이 출석이며, 상한으로 XP 가 0 이어도 출석이다.
-- 나머지 규칙(기준일 = 오늘 출석했으면 오늘, 아니면 어제)은 그대로.
create or replace function public.ssong_streak(p_user_id uuid, p_now timestamptz)
returns table (streak int, attended_today boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with days as (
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

-- 16) 홈 대시보드 집계 RPC (기존 함수 교체: 인자·반환형·필드 동일)
-- 바뀐 점: 잔디(grass) 칸 숫자에 "그날 문장 만들기로 답한 서로 다른 문장 수"를 더한다
-- (= 단어 수 + 말하기 문장 수 + 문장 만들기 문장 수). 답하지 않고 마감된 문항은 세지 않는다.
-- today_xp·week_xp 는 원래 모든 XP 기록을 더하므로 문장 만들기 XP 가 그대로 포함된다.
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
          select a.d, sum(a.c)::int as c
            from (
              select (l.answered_at at time zone 'Asia/Seoul')::date as d, count(distinct l.word_id) as c
                from public.ssong_study_logs l
               where l.user_id = v_uid
                 and l.answered_at >= (v_grass_start::timestamp at time zone 'Asia/Seoul')
               group by 1
              union all
              select (r.created_at at time zone 'Asia/Seoul')::date, count(distinct r.sentence_id)
                from public.ssong_speaking_results r
               where r.user_id = v_uid
                 and r.created_at >= (v_grass_start::timestamp at time zone 'Asia/Seoul')
               group by 1
              union all
              select (b.answered_at at time zone 'Asia/Seoul')::date, count(distinct b.sentence_id)
                from public.ssong_build_results b
               where b.user_id = v_uid
                 and b.answered
                 and b.answered_at >= (v_grass_start::timestamp at time zone 'Asia/Seoul')
               group by 1
            ) a
           group by a.d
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
revoke execute on function public.ssong_start_build() from public, anon;
grant execute on function public.ssong_start_build() to authenticated;
revoke execute on function public.ssong_answer_build(uuid, int, int[]) from public, anon;
grant execute on function public.ssong_answer_build(uuid, int, int[]) to authenticated;
revoke execute on function public.ssong_finish_build(uuid) from public, anon;
grant execute on function public.ssong_finish_build(uuid) to authenticated;
revoke execute on function public.ssong_get_dashboard() from public, anon;
grant execute on function public.ssong_get_dashboard() to authenticated;
