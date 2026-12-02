-- M4: 문장 따라 말하기 (말하기 연습)
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / ALTER / 정책 / 함수 / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. ssong_ 테이블 데이터 INSERT / UPDATE / DELETE 도 없다(문장 시드는 별도 파일).
-- 바뀌지 않는 것: 단어 학습·복습의 선정·판정·XP(ssong_xp_for), 주간 랭킹 함수, 친구 기능.
-- 기존 함수 중 교체하는 것(인자·반환형·응답 필드 모양 동일):
--   ssong_streak      : 출석 = 그날 단어 세트 보너스(set_bonus) 기록 "또는" 말하기 세트 제출
--   ssong_get_dashboard: 잔디 칸 숫자 = 그날 학습한 서로 다른 단어 수 + 말하기로 연습한 서로 다른 문장 수
-- 인식된 텍스트(transcript)는 어디에도 저장하지 않는다. 점수·통과 여부·시도 횟수만 저장한다.
-- 날짜 기준은 한국 시간(Asia/Seoul). 말하기 XP 하루 상한도 한국 날짜 기준이다.

-- 1) 문장: 콘텐츠 파일(content/sentences/{lang}/{level}.json)의 key 를 content_key 로 보관한다
create table public.ssong_sentences (
  id uuid primary key default gen_random_uuid(),
  content_key text not null
    constraint ssong_sentences_content_key_key unique,
  lang text not null
    constraint ssong_sentences_lang_check check (lang in ('en', 'ja', 'ko')),
  level smallint not null
    constraint ssong_sentences_level_range check (level between 0 and 5),
  sentence text not null,
  translation text not null,
  created_at timestamptz not null default now()
);

create index ssong_sentences_lang_level_idx on public.ssong_sentences (lang, level);

-- 2) 문장 트랙(목적별 필터). "단어 공부(vocab)" 목적은 트랙 없이 레벨 전체를 쓴다(단어와 같은 규칙).
create table public.ssong_sentence_tracks (
  sentence_id uuid not null references public.ssong_sentences (id) on delete cascade,
  track text not null
    constraint ssong_sentence_tracks_track_check check (track in ('daily', 'travel', 'business', 'exam')),
  primary key (sentence_id, track)
);

create index ssong_sentence_tracks_track_idx on public.ssong_sentence_tracks (track, sentence_id);

-- 3) 말하기 세션: 서버가 고른 문장 목록(정답 문장 포함). 제출 검증·채점에 쓴다.
--    items: [{"sentence_id": uuid, "sentence": 정답 문장, "translation": 번역}] (선정 순서, 시작 시점의 문장을 그대로 보관)
--    track: 목적 트랙(vocab 이면 null = 트랙 필터 없음)
--    mode: 제출 때 정한다. 모든 문장이 음성 인식이면 stt, 모두 자기 평가면 self, 섞였으면 mixed
create table public.ssong_speaking_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lang text not null,
  level smallint not null,
  purpose text not null,
  track text,
  filled_from_daily boolean not null default false,
  items jsonb not null,
  status text not null default 'started'
    constraint ssong_speaking_sessions_status_check check (status in ('started', 'submitted')),
  mode text
    constraint ssong_speaking_sessions_mode_check check (mode is null or mode in ('stt', 'self', 'mixed')),
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  constraint ssong_speaking_sessions_submitted_check check ((status = 'submitted') = (submitted_at is not null))
);

create index ssong_speaking_sessions_user_idx on public.ssong_speaking_sessions (user_id, created_at desc);

-- 4) 말하기 결과: 문장별 점수(0~100, 자기 평가는 null)·통과 여부·시도 횟수. 인식 텍스트는 없다.
create table public.ssong_speaking_results (
  session_id uuid not null references public.ssong_speaking_sessions (id) on delete cascade,
  sentence_id uuid not null references public.ssong_sentences (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  ord smallint not null,
  mode text not null
    constraint ssong_speaking_results_mode_check check (mode in ('stt', 'self')),
  score smallint
    constraint ssong_speaking_results_score_check check (score is null or score between 0 and 100),
  passed boolean not null,
  attempts smallint not null
    constraint ssong_speaking_results_attempts_check check (attempts between 0 and 99),
  created_at timestamptz not null default now(),
  primary key (session_id, sentence_id),
  constraint ssong_speaking_results_score_mode_check check ((mode = 'stt') = (score is not null))
);

create index ssong_speaking_results_user_sentence_idx on public.ssong_speaking_results (user_id, sentence_id);
create index ssong_speaking_results_user_time_idx on public.ssong_speaking_results (user_id, created_at);

-- 5) XP 기록 확장: 말하기 세션도 같은 표에 기록한다.
--    - 새 kind: 'speaking'(문장 XP), 'speaking_bonus'(말하기 세트 완료 보너스). 단어의 'set_bonus' 와 섞이지 않는다.
--    - session_id 는 단어 세션(ssong_study_sessions) 외래 키라서, 말하기는 speaking_session_id 에 넣는다.
--      둘 중 정확히 하나만 채운다. 기존 unique (session_id, kind) 는 그대로, 말하기는 unique (speaking_session_id, kind).
--    - 기존 행은 모두 session_id 가 있고 kind 가 correct / set_bonus 라 새 제약을 그대로 통과한다.
alter table public.ssong_xp_events
  alter column session_id drop not null,
  add column speaking_session_id uuid references public.ssong_speaking_sessions (id) on delete cascade,
  drop constraint ssong_xp_events_kind_check,
  add constraint ssong_xp_events_kind_check
    check (kind in ('correct', 'set_bonus', 'speaking', 'speaking_bonus')),
  add constraint ssong_xp_events_one_session_check
    check (num_nonnulls(session_id, speaking_session_id) = 1),
  add constraint ssong_xp_events_speaking_kind_check
    check ((speaking_session_id is not null) = (kind in ('speaking', 'speaking_bonus'))),
  add constraint ssong_xp_events_speaking_session_kind_key unique (speaking_session_id, kind);

-- 6) RLS 와 권한
alter table public.ssong_sentences enable row level security;
alter table public.ssong_sentence_tracks enable row level security;
alter table public.ssong_speaking_sessions enable row level security;
alter table public.ssong_speaking_results enable row level security;

-- 문장·트랙: 정책 없음 → 클라이언트 직접 조회 불가 (R-25 와 달리 처음부터 RPC 응답으로만 본다)
-- 말하기 세션: 정책 없음 → 클라이언트 접근 불가 (정답 문장 목록, RPC 안에서만 사용)
-- 말하기 결과: 본인 행 조회만 (점수·통과·시도 횟수뿐, 인식 텍스트 없음)
create policy ssong_speaking_results_select_own
  on public.ssong_speaking_results
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.ssong_sentences from anon, authenticated;
revoke all on table public.ssong_sentence_tracks from anon, authenticated;
revoke all on table public.ssong_speaking_sessions from anon, authenticated;
revoke all on table public.ssong_speaking_results from anon, authenticated;
grant select on table public.ssong_speaking_results to authenticated;

-- 7) 말하기 규칙 값 (교체 단위): 통과 점수, 문장 XP(음성 인식 통과 / 자기 평가 통과), 세트 보너스, 하루 상한, 세트 크기.
--    값을 바꿀 때 이 함수만 바꾼다. 화면의 표시용 미리보기(src/lib/speaking/score.ts)의 통과 점수도 같이 맞춘다.
create function public.ssong_speaking_rules()
returns table (pass_score int, stt_xp int, self_xp int, bonus_xp int, daily_cap int, set_size int)
language sql
immutable
set search_path = ''
as $$
  select 70, 15, 5, 20, 300, 10
$$;

revoke execute on function public.ssong_speaking_rules() from public, anon, authenticated;

-- 8) 채점용 정규화 (교체 단위, 화면의 normalizeSpeech 와 같은 규칙):
--    아포스트로피(' ’ ‘ ` ´ ʼ) 삭제 → 영문·숫자 외 문자는 공백 → 소문자 → 단어로 나눔 → 0~20 숫자는 영어 단어로
--    (예: "Don't wait 2 minutes!" → {dont, wait, two, minutes})
create function public.ssong_speaking_words(p_text text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    array_agg(
      case
        when t.w ~ '^[0-9]{1,2}$' and t.w::int <= 20 then
          (array['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
                 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen',
                 'nineteen', 'twenty'])[t.w::int + 1]
        else t.w
      end
      order by t.ord
    ),
    '{}'::text[]
  )
  from unnest(
    regexp_split_to_array(
      lower(btrim(regexp_replace(regexp_replace(coalesce(p_text, ''), '[''’‘`´ʼ]', '', 'g'), '[^A-Za-z0-9]+', ' ', 'g'))),
      ' '
    )
  ) with ordinality as t (w, ord)
  where t.w <> ''
$$;

revoke execute on function public.ssong_speaking_words(text) from public, anon, authenticated;

-- 9) 채점 (교체 단위): 정규화한 단어열의 최장 공통 부분수열(LCS, 순서 고려) 길이 / max(정답 단어 수, 말한 단어 수) × 100,
--    반올림 정수 0~100. 둘 중 하나라도 비면 0. 통과 여부는 ssong_speaking_rules().pass_score 이상.
--    화면 미리보기(src/lib/speaking/score.ts)와 같은 결과인지 공용 벡터(src/lib/speaking/scoreVectors.json)로 양쪽에서 검증한다.
create function public.ssong_speaking_score(p_target text, p_spoken text)
returns int
language plpgsql
immutable
set search_path = ''
as $$
declare
  a text[] := public.ssong_speaking_words(p_target);
  b text[] := public.ssong_speaking_words(p_spoken);
  n int := cardinality(a);
  m int := cardinality(b);
  prev int[];
  cur int[];
  i int;
  j int;
begin
  if n = 0 or m = 0 then
    return 0;
  end if;
  prev := array_fill(0, array[m + 1]);
  for i in 1..n loop
    cur := array_fill(0, array[m + 1]);
    for j in 1..m loop
      if a[i] = b[j] then
        cur[j + 1] := prev[j] + 1;
      else
        cur[j + 1] := greatest(prev[j + 1], cur[j]);
      end if;
    end loop;
    prev := cur;
  end loop;
  return round(100.0 * prev[m + 1] / greatest(n, m))::int;
end;
$$;

revoke execute on function public.ssong_speaking_score(text, text) from public, anon, authenticated;

-- 10) 오늘(KST) 이미 받은 말하기 XP (내부용)
create function public.ssong_speaking_xp_today(p_user_id uuid, p_now timestamptz)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(e.xp), 0)::int
    from public.ssong_xp_events e
   where e.user_id = p_user_id
     and e.kind in ('speaking', 'speaking_bonus')
     and e.created_at >= (((p_now at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul')
     and e.created_at <= p_now
$$;

revoke execute on function public.ssong_speaking_xp_today(uuid, timestamptz) from public, anon, authenticated;

-- 11) 상한 적용 (교체 단위, 순수 계산): 오늘 이미 받은 말하기 XP(p_used)와 이번 세트의 원래 XP(문장, 보너스)로
--     실제 지급값을 정한다. 남은 한도 안에서 세트 보너스를 먼저, 그다음 문장 XP 를 채운다(초과분만 잘린다).
create function public.ssong_speaking_award(p_used int, p_sentence_xp int, p_bonus_xp int, p_cap int)
returns table (sentence_xp int, bonus_xp int)
language sql
immutable
set search_path = ''
as $$
  with r as (
    select greatest(p_cap - greatest(coalesce(p_used, 0), 0), 0) as remaining
  ),
  b as (
    select r.remaining, least(greatest(coalesce(p_bonus_xp, 0), 0), r.remaining) as bx from r
  )
  select least(greatest(coalesce(p_sentence_xp, 0), 0), b.remaining - b.bx), b.bx from b
$$;

revoke execute on function public.ssong_speaking_award(int, int, int, int) from public, anon, authenticated;

-- 12) 시작 응답 (내부용)
-- {status: ok, session_id, resumed, lang, level, purpose, track, filled_from_daily,
--  sentences: [{id, sentence, translation}], pass_score, daily_cap, today_speaking_xp}
create function public.ssong_speaking_payload(p_session_id uuid, p_resumed boolean)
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
    'sentences', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object('id', q.item ->> 'sentence_id', 'sentence', q.item ->> 'sentence', 'translation', q.item ->> 'translation')
          order by q.ord
        ),
        '[]'::jsonb
      )
      from jsonb_array_elements(s.items) with ordinality as q (item, ord)
    ),
    'pass_score', r.pass_score,
    'daily_cap', r.daily_cap,
    'today_speaking_xp', public.ssong_speaking_xp_today(s.user_id, now())
  )
  from public.ssong_speaking_sessions s
  cross join public.ssong_speaking_rules() r
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_speaking_payload(uuid, boolean) from public, anon, authenticated;

-- 13) 제출 결과 (내부용). 이미 제출된 세션도 저장된 값으로 같은 모양을 돌려준다.
-- {status, session_id, mode, total, passed,
--  results: [{sentence_id, sentence, translation, mode, score(자기 평가는 null), passed, attempts}],
--  xp_sentence, xp_bonus, xp_total, xp_full(상한 없이 받았을 값), capped, daily_cap, today_speaking_xp}
create function public.ssong_speaking_result(p_session_id uuid, p_status text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', p_status,
    'session_id', s.id,
    'mode', s.mode,
    'total', r.total,
    'passed', r.passed,
    'results', r.results,
    'xp_sentence', x.xp_sentence,
    'xp_bonus', x.xp_bonus,
    'xp_total', x.xp_sentence + x.xp_bonus,
    'xp_full', r.full_xp,
    'capped', x.xp_sentence + x.xp_bonus < r.full_xp,
    'daily_cap', rules.daily_cap,
    'today_speaking_xp', public.ssong_speaking_xp_today(s.user_id, now())
  )
  from public.ssong_speaking_sessions s
  cross join public.ssong_speaking_rules() rules
  cross join lateral (
    select
      count(sr.sentence_id)::int as total,
      count(sr.sentence_id) filter (where sr.passed)::int as passed,
      (coalesce(sum(case when sr.passed and sr.mode = 'stt' then rules.stt_xp
                         when sr.passed and sr.mode = 'self' then rules.self_xp
                         else 0 end), 0) + rules.bonus_xp)::int as full_xp,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'sentence_id', sr.sentence_id,
            'sentence', q.item ->> 'sentence',
            'translation', q.item ->> 'translation',
            'mode', sr.mode,
            'score', sr.score,
            'passed', sr.passed,
            'attempts', sr.attempts
          )
          order by sr.ord
        ) filter (where sr.sentence_id is not null),
        '[]'::jsonb
      ) as results
    from public.ssong_speaking_results sr
    left join lateral (
      select e.item from jsonb_array_elements(s.items) e (item)
       where (e.item ->> 'sentence_id')::uuid = sr.sentence_id
       limit 1
    ) q on true
    where sr.session_id = s.id
  ) r
  cross join lateral (
    select
      coalesce(sum(e.xp) filter (where e.kind = 'speaking'), 0)::int as xp_sentence,
      coalesce(sum(e.xp) filter (where e.kind = 'speaking_bonus'), 0)::int as xp_bonus
    from public.ssong_xp_events e
    where e.speaking_session_id = s.id
  ) x
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_speaking_result(uuid, text) from public, anon, authenticated;

-- 14) 말하기 시작 RPC: 서버가 문장을 고른다. 레벨·목적은 사용자 학습 설정(ssong_user_settings)을 따른다.
-- 결과 status: ok | not_authenticated | not_registered | no_settings | no_content
-- - 한 세트 = ssong_speaking_rules().set_size(10) 문장
-- - 목적 트랙 문장 중 아직 시도(제출)하지 않은 문장을 먼저, 그다음 시도한 문장. 같은 묶음 안에서는 무작위
-- - 목적 트랙 문장이 세트보다 적으면 같은 레벨 daily 트랙으로 채우고 filled_from_daily = true (여기서도 미시도 우선)
-- - vocab 목적은 트랙 필터 없이 레벨 전체
-- - 설정 변경 뒤에 만든 12시간 이내 미제출 세션이 있으면 그 세션을 다시 돌려준다(resumed = true, 새로고침 대응)
create function public.ssong_start_speaking()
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
    from public.ssong_speaking_sessions s
   where s.user_id = v_uid
     and s.status = 'started'
     and s.created_at > now() - interval '12 hours'
     and s.created_at >= v_settings.updated_at
   order by s.created_at desc
   limit 1;
  if v_session_id is not null then
    return public.ssong_speaking_payload(v_session_id, true);
  end if;

  select r.set_size into v_size from public.ssong_speaking_rules() r;
  v_track := case when v_settings.purpose = 'vocab' then null else v_settings.purpose end;

  select coalesce(array_agg(c.id order by c.rn), '{}'::uuid[]) into v_ids
    from (
      select s.id,
             row_number() over (
               order by exists (
                 select 1 from public.ssong_speaking_results r where r.user_id = v_uid and r.sentence_id = s.id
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
                   select 1 from public.ssong_speaking_results r where r.user_id = v_uid and r.sentence_id = s.id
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

  insert into public.ssong_speaking_sessions (user_id, lang, level, purpose, track, filled_from_daily, items)
  select v_uid, v_settings.lang, v_settings.level, v_settings.purpose, v_track, v_filled,
         jsonb_agg(
           jsonb_build_object('sentence_id', s.id, 'sentence', s.sentence, 'translation', s.translation)
           order by o.ord
         )
    from unnest(v_ids) with ordinality as o (id, ord)
    join public.ssong_sentences s on s.id = o.id
  returning id into v_session_id;

  return public.ssong_speaking_payload(v_session_id, false);
end;
$$;

-- 15) 말하기 제출 RPC: 문장별 (인식된 텍스트 또는 자기 평가 결과)만 받는다. 점수·통과·XP 는 서버가 계산한다.
-- p_results: 세션 문장과 정확히 같은 집합(각 1회)의 배열. 원소 형식:
--   {"sentence_id": uuid, "mode": "stt", "transcript": 문자열(최대 500자) | null, "attempts": 0~99}
--   {"sentence_id": uuid, "mode": "self", "self_passed": true | false, "attempts": 0~99}
--   (transcript 가 null 이면 말하지 않음 = 0점)
-- 결과 status: ok | already_submitted (+ ssong_speaking_result 필드) | not_authenticated | not_found | invalid_results
-- - 같은 세션 재제출: 저장된 결과를 그대로 돌려준다(already_submitted). XP 는 다시 쌓이지 않는다(유니크 제약으로 이중 방어).
-- - XP: 음성 인식 통과 문장당 15, 자기 평가 통과 문장당 5, 세트 완료 보너스 20 (ssong_speaking_rules)
-- - 하루 상한 300 (KST, 말하기 XP 만): 남은 한도 안에서 보너스 → 문장 XP 순으로 지급, 초과분만 자른다(ssong_speaking_award).
-- - transcript 는 채점에만 쓰고 저장하지 않는다.
create function public.ssong_submit_speaking(p_session_id uuid, p_results jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.ssong_speaking_sessions%rowtype;
  v_rules record;
  v_total int;
  v_now timestamptz := now();
  v_raw_sentence int;
  v_used int;
  v_award record;
  v_mode text;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;

  if p_session_id is null then
    return jsonb_build_object('status', 'invalid_results');
  end if;

  -- 같은 세션 동시 제출을 막기 위해 행 잠금
  select * into v_session
    from public.ssong_speaking_sessions s
   where s.id = p_session_id
     and s.user_id = v_uid
   for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_session.status = 'submitted' then
    return public.ssong_speaking_result(p_session_id, 'already_submitted');
  end if;

  if p_results is null or jsonb_typeof(p_results) <> 'array' then
    return jsonb_build_object('status', 'invalid_results');
  end if;

  -- 원소 형식
  if exists (
    select 1
      from jsonb_array_elements(p_results) e
     where jsonb_typeof(e) <> 'object'
        or jsonb_typeof(e -> 'sentence_id') is distinct from 'string'
        or (e ->> 'sentence_id') !~ '^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$'
        or jsonb_typeof(e -> 'attempts') is distinct from 'number'
        or (e ->> 'attempts') !~ '^[0-9]{1,2}$'
        or (e ->> 'mode') is null
        or (e ->> 'mode') not in ('stt', 'self')
        or ((e ->> 'mode') = 'stt'
            and coalesce(jsonb_typeof(e -> 'transcript'), 'null') not in ('string', 'null'))
        or ((e ->> 'mode') = 'stt' and char_length(coalesce(e ->> 'transcript', '')) > 500)
        or ((e ->> 'mode') = 'self' and jsonb_typeof(e -> 'self_passed') is distinct from 'boolean')
  ) then
    return jsonb_build_object('status', 'invalid_results');
  end if;

  -- 세션 문장과 정확히 같은 집합인지 (개수, 중복, 다른 문장)
  v_total := jsonb_array_length(v_session.items);
  if jsonb_array_length(p_results) <> v_total
     or (select count(distinct (e ->> 'sentence_id')::uuid) from jsonb_array_elements(p_results) e) <> v_total
     or exists (
       select 1
         from jsonb_array_elements(p_results) e
         left join jsonb_array_elements(v_session.items) q
           on (q ->> 'sentence_id')::uuid = (e ->> 'sentence_id')::uuid
        where q is null
     ) then
    return jsonb_build_object('status', 'invalid_results');
  end if;

  select * into v_rules from public.ssong_speaking_rules();

  -- 서버 채점 → 결과 저장 (인식 텍스트는 저장하지 않는다)
  insert into public.ssong_speaking_results (session_id, sentence_id, user_id, ord, mode, score, passed, attempts, created_at)
  select p_session_id,
         (q.item ->> 'sentence_id')::uuid,
         v_uid,
         q.ord,
         c.mode,
         c.score,
         case when c.mode = 'stt' then c.score >= v_rules.pass_score else (e ->> 'self_passed')::boolean end,
         (e ->> 'attempts')::smallint,
         v_now
    from jsonb_array_elements(v_session.items) with ordinality as q (item, ord)
    join jsonb_array_elements(p_results) e
      on (e ->> 'sentence_id')::uuid = (q.item ->> 'sentence_id')::uuid
   cross join lateral (
     select e ->> 'mode' as mode,
            case when (e ->> 'mode') = 'stt'
                 then public.ssong_speaking_score(q.item ->> 'sentence', e ->> 'transcript')
            end as score
   ) c;

  -- XP: 같은 사용자의 말하기 제출끼리 하루 상한을 넘지 않게 프로필 행을 잠그고 계산한다
  perform 1 from public.ssong_profiles p where p.user_id = v_uid for update;

  select coalesce(sum(case when r.passed and r.mode = 'stt' then v_rules.stt_xp
                           when r.passed and r.mode = 'self' then v_rules.self_xp
                           else 0 end), 0)::int
    into v_raw_sentence
    from public.ssong_speaking_results r
   where r.session_id = p_session_id;

  v_used := public.ssong_speaking_xp_today(v_uid, v_now);
  select * into v_award from public.ssong_speaking_award(v_used, v_raw_sentence, v_rules.bonus_xp, v_rules.daily_cap);

  insert into public.ssong_xp_events (user_id, speaking_session_id, kind, xp, created_at)
  select v_uid, p_session_id, k.kind, k.xp, v_now
    from (values ('speaking', v_award.sentence_xp), ('speaking_bonus', v_award.bonus_xp)) as k (kind, xp)
   where k.xp > 0
  on conflict (speaking_session_id, kind) do nothing;

  select case
           when bool_and(r.mode = 'stt') then 'stt'
           when bool_and(r.mode = 'self') then 'self'
           else 'mixed'
         end
    into v_mode
    from public.ssong_speaking_results r
   where r.session_id = p_session_id;

  update public.ssong_speaking_sessions
     set status = 'submitted',
         mode = v_mode,
         submitted_at = v_now
   where id = p_session_id;

  return public.ssong_speaking_result(p_session_id, 'ok');
end;
$$;

-- 16) 연속 출석 (내부용, 기존 함수 교체: 인자·반환형 동일)
-- 바뀐 점: 출석일 = 단어 세트 보너스(set_bonus) 기록이 있는 날 "또는" 말하기 세트를 제출한 날(KST).
-- 말하기는 하루 상한으로 XP 가 0 이어도 제출만 하면 출석이다(XP 기록이 아니라 제출 시각 기준).
-- 나머지 규칙(기준일 = 오늘 출석했으면 오늘, 아니면 어제)은 M3 와 같다.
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

-- 17) 홈 대시보드 집계 RPC (기존 함수 교체: 인자·반환형·필드 동일)
-- 바뀐 점: 잔디(grass) 칸 숫자 = 그날 학습·복습한 서로 다른 단어 수 + 그날 말하기로 연습한 서로 다른 문장 수.
-- today_xp·week_xp 는 원래 모든 XP 기록을 더하므로 말하기 XP 가 그대로 포함된다. streak 는 위 ssong_streak 를 따른다.
-- today_words(오늘 학습한 단어 수)·누적·레벨별·복습 대기는 단어만 센다(그대로).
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
revoke execute on function public.ssong_start_speaking() from public, anon;
grant execute on function public.ssong_start_speaking() to authenticated;
revoke execute on function public.ssong_submit_speaking(uuid, jsonb) from public, anon;
grant execute on function public.ssong_submit_speaking(uuid, jsonb) to authenticated;
revoke execute on function public.ssong_get_dashboard() from public, anon;
grant execute on function public.ssong_get_dashboard() to authenticated;
