-- M10-A: 철자 쓰기 연습 (한국어 뜻을 보고 영어 단어를 직접 입력)
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / ALTER / 함수 / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. ssong_ 테이블 데이터 INSERT / UPDATE / DELETE 도 없다.
-- 단어는 ssong_words(콘텐츠 그대로)와 ssong_user_words(복습 상자)를 읽기만 한다(새 콘텐츠 없음).
-- 연습 모드다: 복습 기록(ssong_user_words·ssong_study_logs·ssong_user_sentences)에 쓰지 않는다(SRS 미반영).
-- 입력한 글자(제출한 텍스트)는 어디에도 저장하지 않는다. 정답 여부만 기록한다.
-- 바뀌지 않는 것: 단어 학습·복습·말하기·문장 만들기·문장 퀴즈의 선정·판정·XP, 주간·전체 랭킹 함수, 친구 기능,
--                 복습 간격 함수(ssong_srs_next), 홈 "오늘의 학습" 체크리스트(ssong_get_today_progress).
-- 기존 함수 중 교체하는 것(인자·반환형 동일, 응답 모양 동일):
--   ssong_streak      : 출석일에 "철자 쓰기 세트를 완료(모든 문항 답함)하고 마감한 날" 을 더한다
--   ssong_get_dashboard: 잔디 칸 숫자에 철자 쓰기로 답한 서로 다른 단어 수를 더한다 (필드 추가·삭제 없음)
-- 정답 단어는 답하기 전에는 어떤 응답에도 넣지 않는다(세션·결과 테이블은 RPC 전용).
-- 날짜 기준은 한국 시간(Asia/Seoul). 철자 쓰기 XP 하루 상한도 한국 날짜 기준이며 다른 활동의 상한과 따로 센다.

-- 1) 철자 쓰기 세션: 서버가 고른 단어와 정답. RPC 안에서만 쓴다.
--    items: [{"word_id": uuid, "word": 정답 단어, "meaning": 한국어 뜻}] (문항 순서대로)
--    completed: 마감 때 정한다. 모든 문항에 답했으면 true (세트 보너스·출석 조건)
create table public.ssong_spell_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lang text not null,
  level smallint not null,
  purpose text not null,
  track text,
  filled_from_daily boolean not null default false,
  items jsonb not null,
  status text not null default 'started'
    constraint ssong_spell_sessions_status_check check (status in ('started', 'submitted')),
  completed boolean,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  constraint ssong_spell_sessions_submitted_check check ((status = 'submitted') = (submitted_at is not null)),
  constraint ssong_spell_sessions_completed_check check ((status = 'submitted') = (completed is not null))
);

create index ssong_spell_sessions_user_idx on public.ssong_spell_sessions (user_id, created_at desc);

-- 2) 문항 결과: 문항당 한 행. 답한 문항은 답할 때, 답하지 않은 문항은 마감 때(answered = false, 오답) 만든다.
--    입력한 글자는 저장하지 않는다(열이 없다).
create table public.ssong_spell_results (
  session_id uuid not null references public.ssong_spell_sessions (id) on delete cascade,
  ord smallint not null,
  word_id uuid not null references public.ssong_words (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  answered boolean not null,
  correct boolean not null,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (session_id, ord),
  constraint ssong_spell_results_answered_check check (answered = (answered_at is not null)),
  constraint ssong_spell_results_correct_check check (answered or not correct)
);

create index ssong_spell_results_user_time_idx on public.ssong_spell_results (user_id, answered_at);

-- 3) XP 기록 확장: 철자 쓰기 세션도 같은 표에 기록한다.
--    - 새 kind: 'spell'(정답 XP), 'spell_bonus'(세트 완료 보너스)
--    - spell_session_id 에 넣고, 세션 id 다섯 가지
--      (session_id / speaking_session_id / build_session_id / squiz_session_id / spell_session_id) 중 정확히 하나만 채운다.
--    - 기존 행은 기존 세션 id 하나만 있고 kind 가 기존 값이라 새 제약을 그대로 통과한다.
alter table public.ssong_xp_events
  add column spell_session_id uuid references public.ssong_spell_sessions (id) on delete cascade,
  drop constraint ssong_xp_events_kind_check,
  add constraint ssong_xp_events_kind_check
    check (kind in ('correct', 'set_bonus', 'speaking', 'speaking_bonus', 'build', 'build_bonus',
                    'squiz', 'squiz_bonus', 'spell', 'spell_bonus')),
  drop constraint ssong_xp_events_one_session_check,
  add constraint ssong_xp_events_one_session_check
    check (num_nonnulls(session_id, speaking_session_id, build_session_id, squiz_session_id, spell_session_id) = 1),
  add constraint ssong_xp_events_spell_kind_check
    check ((spell_session_id is not null) = (kind in ('spell', 'spell_bonus'))),
  add constraint ssong_xp_events_spell_session_kind_key unique (spell_session_id, kind);

-- 4) RLS 와 권한: 새 테이블 둘 모두 정책 없음 + 권한 회수 → 클라이언트 직접 접근 불가 (RPC 안에서만 사용)
alter table public.ssong_spell_sessions enable row level security;
alter table public.ssong_spell_results enable row level security;

revoke all on table public.ssong_spell_sessions from anon, authenticated;
revoke all on table public.ssong_spell_results from anon, authenticated;

-- 5) 철자 쓰기 규칙 값 (교체 단위): 정답 XP, 세트 완료 보너스, 하루 상한, 세트 크기, 입력 최대 길이.
--    정답 10 / 보너스 20 / 상한 300 은 문장 만들기·문장 퀴즈와 같은 값이다(상한 버킷은 따로).
create function public.ssong_spell_rules()
returns table (correct_xp int, bonus_xp int, daily_cap int, set_size int, max_input int)
language sql
immutable
set search_path = ''
as $$
  select 10, 20, 300, 10, 64
$$;

revoke execute on function public.ssong_spell_rules() from public, anon, authenticated;

-- 6) 채점 정규화 (교체 단위): 앞뒤 공백(줄바꿈·탭 포함) 제거 + 소문자. 가운데 글자는 그대로 둔다.
create function public.ssong_spell_normalize(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(regexp_replace(coalesce(p_text, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'))
$$;

revoke execute on function public.ssong_spell_normalize(text) from public, anon, authenticated;

-- 7) 채점 (교체 단위): 정규화한 입력이 비어 있지 않고 정규화한 정답과 철자가 정확히 같으면 정답. 부분 점수 없음.
create function public.ssong_spell_check(p_input text, p_word text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select public.ssong_spell_normalize(p_input) <> ''
     and public.ssong_spell_normalize(p_input) = public.ssong_spell_normalize(p_word)
$$;

revoke execute on function public.ssong_spell_check(text, text) from public, anon, authenticated;

-- 8) 오늘(KST) 이미 받은 철자 쓰기 XP (내부용). 다른 활동의 XP 는 세지 않는다.
create function public.ssong_spell_xp_today(p_user_id uuid, p_now timestamptz)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(e.xp), 0)::int
    from public.ssong_xp_events e
   where e.user_id = p_user_id
     and e.kind in ('spell', 'spell_bonus')
     and e.created_at >= (((p_now at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul')
     and e.created_at <= p_now
$$;

revoke execute on function public.ssong_spell_xp_today(uuid, timestamptz) from public, anon, authenticated;

-- 9) 단어 고르기 (내부용, 교체 단위). 이미 고른 p_exclude 를 빼고 최대 p_limit 개를 고른다.
--    대상: 같은 언어·레벨의 학습 단어(영문자로만 된 단어), p_track 이 있으면 그 트랙 단어만.
--    순서: 이미 배운 단어(ssong_user_words 에 상자가 있는 단어)를 먼저, 그 안에서는 상자가 낮은 순,
--          그다음 아직 배우지 않은 단어. 같은 묶음 안에서는 무작위.
create function public.ssong_spell_pick(
  p_user_id uuid, p_lang text, p_level int, p_track text, p_exclude uuid[], p_limit int
)
returns uuid[]
language sql
volatile
security definer
set search_path = ''
as $$
  select coalesce(array_agg(c.id order by c.rn), '{}'::uuid[])
    from (
      select w.id,
             row_number() over (order by (uw.box is null), uw.box, random()) as rn
        from public.ssong_words w
        left join public.ssong_user_words uw on uw.user_id = p_user_id and uw.word_id = w.id
       where w.lang = p_lang
         and w.level = p_level
         and w.word ~ '^[A-Za-z]+$'
         and (p_track is null
              or exists (select 1 from public.ssong_word_tracks t where t.word_id = w.id and t.track = p_track))
         and w.id <> all (coalesce(p_exclude, '{}'::uuid[]))
    ) c
   where c.rn <= greatest(coalesce(p_limit, 0), 0)
$$;

revoke execute on function public.ssong_spell_pick(uuid, text, int, text, uuid[], int) from public, anon, authenticated;

-- 10) 시작 응답 (내부용). 답하지 않은 문항에는 정답 단어를 넣지 않는다(뜻과 글자 수만).
-- {status: ok, session_id, resumed, lang, level, purpose, track, filled_from_daily, daily_cap, today_spell_xp,
--  items: [{ord, meaning, length, answered} + 답한 문항만 {correct, word}]}
create function public.ssong_spell_payload(p_session_id uuid, p_resumed boolean)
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
    'today_spell_xp', public.ssong_spell_xp_today(s.user_id, now()),
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'ord', q.ord,
            'meaning', q.item ->> 'meaning',
            'length', char_length(q.item ->> 'word'),
            'answered', coalesce(r.answered, false)
          )
          || case when r.answered
                  then jsonb_build_object('correct', r.correct, 'word', q.item ->> 'word')
                  else '{}'::jsonb
             end
          order by q.ord
        ),
        '[]'::jsonb
      )
      from jsonb_array_elements(s.items) with ordinality as q (item, ord)
      left join public.ssong_spell_results r on r.session_id = s.id and r.ord = q.ord
    )
  )
  from public.ssong_spell_sessions s
  cross join public.ssong_spell_rules() rules
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_spell_payload(uuid, boolean) from public, anon, authenticated;

-- 11) 답변 응답 (내부용). 답한 뒤에만 정답 단어를 알려 준다. 입력한 글자는 돌려주지 않는다(저장하지 않으므로).
-- {status, session_id, ord, correct, word, meaning}
create function public.ssong_spell_answer_result(p_session_id uuid, p_ord int, p_status text)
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
    'word', s.items -> (r.ord - 1) ->> 'word',
    'meaning', s.items -> (r.ord - 1) ->> 'meaning'
  )
  from public.ssong_spell_sessions s
  join public.ssong_spell_results r on r.session_id = s.id and r.ord = p_ord
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_spell_answer_result(uuid, int, text) from public, anon, authenticated;

-- 12) 마감 결과 (내부용). 이미 마감된 세션도 저장된 값으로 같은 모양을 돌려준다.
-- {status, session_id, total, correct, answered, completed,
--  results: [{ord, word, meaning, answered, correct}],
--  xp_word, xp_bonus, xp_total, xp_full(상한 없이 받았을 값), capped, daily_cap, today_spell_xp}
create function public.ssong_spell_result(p_session_id uuid, p_status text)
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
    'xp_word', x.xp_word,
    'xp_bonus', x.xp_bonus,
    'xp_total', x.xp_word + x.xp_bonus,
    'xp_full', r.correct * rules.correct_xp + case when s.completed then rules.bonus_xp else 0 end,
    'capped', x.xp_word + x.xp_bonus
              < r.correct * rules.correct_xp + case when s.completed then rules.bonus_xp else 0 end,
    'daily_cap', rules.daily_cap,
    'today_spell_xp', public.ssong_spell_xp_today(s.user_id, now())
  )
  from public.ssong_spell_sessions s
  cross join public.ssong_spell_rules() rules
  cross join lateral (
    select
      count(sr.ord)::int as total,
      count(sr.ord) filter (where sr.correct)::int as correct,
      count(sr.ord) filter (where sr.answered)::int as answered,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'ord', sr.ord,
            'word', s.items -> (sr.ord - 1) ->> 'word',
            'meaning', s.items -> (sr.ord - 1) ->> 'meaning',
            'answered', sr.answered,
            'correct', sr.correct
          )
          order by sr.ord
        ) filter (where sr.ord is not null),
        '[]'::jsonb
      ) as results
    from public.ssong_spell_results sr
    where sr.session_id = s.id
  ) r
  cross join lateral (
    select
      coalesce(sum(e.xp) filter (where e.kind = 'spell'), 0)::int as xp_word,
      coalesce(sum(e.xp) filter (where e.kind = 'spell_bonus'), 0)::int as xp_bonus
    from public.ssong_xp_events e
    where e.spell_session_id = s.id
  ) x
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_spell_result(uuid, text) from public, anon, authenticated;

-- 13) 철자 쓰기 시작 RPC (학습 탭): 서버가 단어를 고른다. 레벨·목적은 사용자 학습 설정을 따른다.
-- 결과 status: ok | not_authenticated | not_registered | no_settings | no_content
-- 선정 규칙(ssong_spell_pick):
-- - 한 세트 = ssong_spell_rules().set_size(10) 단어
-- - 목적 트랙 단어 중 이미 배운 단어(상자가 낮은 순) → 아직 배우지 않은 단어. 같은 묶음 안에서는 무작위
-- - 목적 트랙 단어가 세트보다 적으면 같은 레벨 daily 트랙으로 같은 순서로 채우고 filled_from_daily = true
-- - vocab 목적은 트랙 필터 없이 레벨 전체
-- - 설정 변경 뒤에 만든 12시간 이내 미마감 세션이 있으면 그 세션을 다시 돌려준다(resumed = true)
create function public.ssong_start_spelling()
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
    from public.ssong_spell_sessions s
   where s.user_id = v_uid
     and s.status = 'started'
     and s.created_at > now() - interval '12 hours'
     and s.created_at >= v_settings.updated_at
   order by s.created_at desc
   limit 1;
  if v_session_id is not null then
    return public.ssong_spell_payload(v_session_id, true);
  end if;

  select r.set_size into v_size from public.ssong_spell_rules() r;
  v_track := case when v_settings.purpose = 'vocab' then null else v_settings.purpose end;

  v_ids := public.ssong_spell_pick(v_uid, v_settings.lang, v_settings.level, v_track, '{}'::uuid[], v_size);

  if cardinality(v_ids) < v_size and v_track is not null and v_track <> 'daily' then
    v_fill := public.ssong_spell_pick(v_uid, v_settings.lang, v_settings.level, 'daily', v_ids,
                                      v_size - cardinality(v_ids));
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

  insert into public.ssong_spell_sessions (user_id, lang, level, purpose, track, filled_from_daily, items)
  select v_uid, v_settings.lang, v_settings.level, v_settings.purpose, v_track, v_filled,
         jsonb_agg(jsonb_build_object('word_id', w.id, 'word', w.word, 'meaning', w.meaning_ko) order by o.ord)
    from unnest(v_ids) with ordinality as o (id, ord)
    join public.ssong_words w on w.id = o.id
  returning id into v_session_id;

  return public.ssong_spell_payload(v_session_id, false);
end;
$$;

-- 14) 답변 RPC: 문항 하나에 입력한 글자를 받는다. 채점은 서버가 한다(ssong_spell_check). 입력은 저장하지 않는다.
-- p_ord: 문항 번호(1..세트 크기), p_answer: 입력한 글자
-- 결과 status: ok | already_answered (+ ssong_spell_answer_result 필드)
--            | not_authenticated | not_found | invalid_input | finished | expired
-- - 문항당 한 번만 답한다. 이미 답한 문항은 입력과 상관없이 첫 결과를 그대로 돌려준다(already_answered, 수정 불가).
-- - 범위 밖 문항 번호, 빈 입력(공백만 포함), 너무 긴 입력(규칙 값 max_input 초과)은 invalid_input 이고
--   아무것도 저장하지 않는다(실수로 빈 칸을 제출해 문항을 날리지 않게).
-- - 마감된 세션의 남은 문항은 finished, 만든 지 12시간이 지난 세션은 expired(이어하기 기간과 같다).
-- - 복습 기록(ssong_user_words 등)은 바꾸지 않는다(연습 모드).
create function public.ssong_answer_spelling(p_session_id uuid, p_ord int, p_answer text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.ssong_spell_sessions%rowtype;
  v_item jsonb;
  v_max int;
  v_now timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;

  if p_session_id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  -- 같은 세션의 동시 답변·마감과 겹치지 않게 행 잠금
  select * into v_session
    from public.ssong_spell_sessions s
   where s.id = p_session_id
     and s.user_id = v_uid
   for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if p_ord is null or p_ord < 1 or p_ord > jsonb_array_length(v_session.items) then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  if exists (
    select 1 from public.ssong_spell_results r
     where r.session_id = p_session_id and r.ord = p_ord and r.answered
  ) then
    return public.ssong_spell_answer_result(p_session_id, p_ord, 'already_answered');
  end if;

  if v_session.status = 'submitted' then
    return jsonb_build_object('status', 'finished');
  end if;
  if v_session.created_at <= v_now - interval '12 hours' then
    return jsonb_build_object('status', 'expired');
  end if;

  select r.max_input into v_max from public.ssong_spell_rules() r;
  if public.ssong_spell_normalize(p_answer) = '' or char_length(p_answer) > v_max then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  v_item := v_session.items -> (p_ord - 1);

  insert into public.ssong_spell_results (session_id, ord, word_id, user_id, answered, correct, answered_at)
  values (p_session_id, p_ord, (v_item ->> 'word_id')::uuid, v_uid, true,
          public.ssong_spell_check(p_answer, v_item ->> 'word'), v_now);

  return public.ssong_spell_answer_result(p_session_id, p_ord, 'ok');
end;
$$;

-- 15) 마감 RPC: 세트를 끝내고 XP 를 준다.
-- 결과 status: ok | already_finished (+ ssong_spell_result 필드) | not_authenticated | not_found
-- - 멱등: 이미 마감된 세션은 저장된 결과를 그대로 돌려준다. XP 는 다시 쌓이지 않는다(유니크 제약으로 이중 방어).
-- - 답하지 않은 문항은 오답(answered = false)으로 기록한다.
-- - XP: 정답 1개당 10. 세트 완료 보너스 20 은 모든 문항에 답하고 마감했을 때(정오 무관).
-- - 하루 상한 300 (KST, 철자 쓰기 XP 만): 남은 한도 안에서 보너스 → 정답 XP 순으로 지급(ssong_speaking_award).
--   상한에 닿아 0 이면 XP 기록 행을 만들지 않는다.
create function public.ssong_finish_spelling(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.ssong_spell_sessions%rowtype;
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
    from public.ssong_spell_sessions s
   where s.id = p_session_id
     and s.user_id = v_uid
   for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_session.status = 'submitted' then
    return public.ssong_spell_result(p_session_id, 'already_finished');
  end if;

  v_completed := (
    select count(*) from public.ssong_spell_results r where r.session_id = p_session_id and r.answered
  ) = jsonb_array_length(v_session.items);

  -- 답하지 않은 문항 = 오답
  insert into public.ssong_spell_results (session_id, ord, word_id, user_id, answered, correct, answered_at)
  select p_session_id, q.ord, (q.item ->> 'word_id')::uuid, v_uid, false, false, null
    from jsonb_array_elements(v_session.items) with ordinality as q (item, ord)
   where not exists (select 1 from public.ssong_spell_results r where r.session_id = p_session_id and r.ord = q.ord);

  select * into v_rules from public.ssong_spell_rules();
  select count(*) filter (where r.correct)::int into v_correct
    from public.ssong_spell_results r
   where r.session_id = p_session_id;

  -- XP: 같은 사용자의 철자 쓰기 마감끼리 하루 상한을 넘지 않게 프로필 행을 잠그고 계산한다
  perform 1 from public.ssong_profiles p where p.user_id = v_uid for update;

  v_used := public.ssong_spell_xp_today(v_uid, v_now);
  select * into v_award
    from public.ssong_speaking_award(
      v_used,
      v_correct * v_rules.correct_xp,
      case when v_completed then v_rules.bonus_xp else 0 end,
      v_rules.daily_cap
    );

  insert into public.ssong_xp_events (user_id, spell_session_id, kind, xp, created_at)
  select v_uid, p_session_id, k.kind, k.xp, v_now
    from (values ('spell', v_award.sentence_xp), ('spell_bonus', v_award.bonus_xp)) as k (kind, xp)
   where k.xp > 0
  on conflict (spell_session_id, kind) do nothing;

  update public.ssong_spell_sessions
     set status = 'submitted',
         completed = v_completed,
         submitted_at = v_now
   where id = p_session_id;

  return public.ssong_spell_result(p_session_id, 'ok');
end;
$$;

-- 16) 연속 출석 (내부용, 기존 함수 교체: 인자·반환형 동일. 바탕 = 20261222000000 의 정의)
-- 바뀐 점: 출석일에 "철자 쓰기 세트를 완료(모든 문항 답함)하고 마감한 날(KST)"을 더한다.
-- 상한으로 XP 가 0 이어도 출석이다. 나머지 규칙은 그대로.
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

-- 17) 홈 대시보드 집계 RPC (기존 함수 교체: 인자·반환형 동일, 응답 키 동일. 바탕 = 20261222000000 의 정의)
-- 바뀐 점: 잔디(grass) 칸 숫자에 "그날 철자 쓰기로 답한 서로 다른 단어 수"를 더한다. 답하지 않고 마감된 문항은 세지 않는다.
-- today_words·learned_words·levels·review_due 는 단어 학습 기록만 세므로 그대로다(철자 쓰기는 SRS 미반영).
-- today_xp·week_xp 는 원래 모든 XP 기록을 더하므로 철자 쓰기 XP 가 그대로 포함된다.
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
    'review_due_sentences', (
      select count(*)
        from public.ssong_user_sentences us
        join public.ssong_sentences s on s.id = us.sentence_id
       where us.user_id = v_uid
         and s.lang = v_lang
         and us.due_at <= v_now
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
              union all
              select (q.answered_at at time zone 'Asia/Seoul')::date, count(distinct q.sentence_id)
                from public.ssong_squiz_results q
               where q.user_id = v_uid
                 and q.answered
                 and q.answered_at >= (v_grass_start::timestamp at time zone 'Asia/Seoul')
               group by 1
              union all
              select (p.answered_at at time zone 'Asia/Seoul')::date, count(distinct p.word_id)
                from public.ssong_spell_results p
               where p.user_id = v_uid
                 and p.answered
                 and p.answered_at >= (v_grass_start::timestamp at time zone 'Asia/Seoul')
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

-- 18) 실행 권한: 클라이언트용 RPC 는 로그인한 사용자(authenticated)만
revoke execute on function public.ssong_start_spelling() from public, anon;
grant execute on function public.ssong_start_spelling() to authenticated;
revoke execute on function public.ssong_answer_spelling(uuid, int, text) from public, anon;
grant execute on function public.ssong_answer_spelling(uuid, int, text) to authenticated;
revoke execute on function public.ssong_finish_spelling(uuid) from public, anon;
grant execute on function public.ssong_finish_spelling(uuid) to authenticated;
revoke execute on function public.ssong_get_dashboard() from public, anon;
grant execute on function public.ssong_get_dashboard() to authenticated;
