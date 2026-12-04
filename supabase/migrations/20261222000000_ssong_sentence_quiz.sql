-- M9-A: 문장 퀴즈 2종(문장 뜻 고르기·문장 빈칸) + 문장 복습(SRS)
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / ALTER / 함수 / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. ssong_ 테이블 데이터 INSERT / UPDATE / DELETE 도 없다.
-- 문장은 ssong_sentences(콘텐츠 그대로), 빈칸 단어·오답 보기는 ssong_words 를 읽기만 한다(새 콘텐츠 없음).
-- 바뀌지 않는 것: 단어 학습·복습·말하기·문장 만들기의 선정·판정·XP, 주간·전체 랭킹 함수, 친구 기능, 복습 간격 함수(ssong_srs_next).
-- 기존 함수 중 교체하는 것(인자·반환형 동일, 응답은 필드 추가만):
--   ssong_streak      : 출석 = 단어 세트 보너스 또는 말하기 제출 또는 문장 만들기 완료 마감 "또는" 문장 퀴즈(학습·복습) 완료 마감
--   ssong_get_dashboard: 잔디 칸 숫자에 문장 퀴즈로 답한 문장 수를 더한다, review_due_sentences(오늘 복습할 문장 수) 필드 추가
-- 정답(정답 뜻·빈칸 단어·정답 번호)은 답하기 전에는 어떤 응답에도 넣지 않는다(세션·결과·복습 테이블은 RPC 전용).
-- 날짜 기준은 한국 시간(Asia/Seoul). 문장 퀴즈 XP 하루 상한도 한국 날짜 기준이며 말하기·문장 만들기 상한과 따로 센다.

-- 1) 문장 퀴즈 세션: 서버가 고른 문장과 만든 문항(정답 포함). RPC 안에서만 쓴다.
--    kind: 'quiz'(학습 탭 문장 퀴즈) | 'review'(복습 탭 문장 복습)
--    items: [{"sentence_id": uuid, "type": "meaning" | "blank", "sentence": 원문, "translation": 번역,
--             "choices": [보기...], "answer": 정답 보기 번호(0부터)}
--            + blank 만 {"blank_sentence": 빈칸("____") 문장, "word": 빈칸 단어}]
--    completed: 마감 때 정한다. 모든 문항에 답했으면 true (세트 보너스·출석 조건)
create table public.ssong_squiz_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null
    constraint ssong_squiz_sessions_kind_check check (kind in ('quiz', 'review')),
  lang text not null,
  level smallint not null,
  purpose text not null,
  track text,
  filled_from_daily boolean not null default false,
  items jsonb not null,
  status text not null default 'started'
    constraint ssong_squiz_sessions_status_check check (status in ('started', 'submitted')),
  completed boolean,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  constraint ssong_squiz_sessions_submitted_check check ((status = 'submitted') = (submitted_at is not null)),
  constraint ssong_squiz_sessions_completed_check check ((status = 'submitted') = (completed is not null))
);

create index ssong_squiz_sessions_user_idx on public.ssong_squiz_sessions (user_id, kind, created_at desc);

-- 2) 문항 결과: 문항당 한 행. 답한 문항은 답할 때, 답하지 않은 문항은 마감 때(answered = false, 오답) 만든다.
create table public.ssong_squiz_results (
  session_id uuid not null references public.ssong_squiz_sessions (id) on delete cascade,
  ord smallint not null,
  sentence_id uuid not null references public.ssong_sentences (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  quiz_type text not null
    constraint ssong_squiz_results_type_check check (quiz_type in ('meaning', 'blank')),
  answered boolean not null,
  correct boolean not null,
  choice smallint
    constraint ssong_squiz_results_choice_check check (choice is null or choice >= 0),
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (session_id, ord),
  constraint ssong_squiz_results_answered_check check (answered = (answered_at is not null)),
  constraint ssong_squiz_results_choice_answered_check check (answered = (choice is not null)),
  constraint ssong_squiz_results_correct_check check (answered or not correct)
);

create index ssong_squiz_results_user_sentence_idx on public.ssong_squiz_results (user_id, sentence_id);
create index ssong_squiz_results_user_time_idx on public.ssong_squiz_results (user_id, answered_at);

-- 3) 사용자별 문장 복습 상태 (상자 0~5). 단어(ssong_user_words)와 같은 모양, 별도 테이블. 쓰기는 RPC 로만.
create table public.ssong_user_sentences (
  user_id uuid not null references auth.users (id) on delete cascade,
  sentence_id uuid not null references public.ssong_sentences (id) on delete cascade,
  box smallint not null
    constraint ssong_user_sentences_box_range check (box between 0 and 5),
  due_at timestamptz not null,
  correct_count int not null default 0
    constraint ssong_user_sentences_correct_count_check check (correct_count >= 0),
  wrong_count int not null default 0
    constraint ssong_user_sentences_wrong_count_check check (wrong_count >= 0),
  last_answered_at timestamptz not null,
  primary key (user_id, sentence_id)
);

create index ssong_user_sentences_user_due_idx on public.ssong_user_sentences (user_id, due_at);

-- 4) XP 기록 확장: 문장 퀴즈(학습·복습) 세션도 같은 표에 기록한다.
--    - 새 kind: 'squiz'(정답 XP), 'squiz_bonus'(세트 완료 보너스)
--    - squiz_session_id 에 넣고, 세션 id 네 가지(session_id / speaking_session_id / build_session_id / squiz_session_id) 중 정확히 하나만 채운다.
--    - 기존 행은 기존 세션 id 하나만 있고 kind 가 기존 값이라 새 제약을 그대로 통과한다.
alter table public.ssong_xp_events
  add column squiz_session_id uuid references public.ssong_squiz_sessions (id) on delete cascade,
  drop constraint ssong_xp_events_kind_check,
  add constraint ssong_xp_events_kind_check
    check (kind in ('correct', 'set_bonus', 'speaking', 'speaking_bonus', 'build', 'build_bonus', 'squiz', 'squiz_bonus')),
  drop constraint ssong_xp_events_one_session_check,
  add constraint ssong_xp_events_one_session_check
    check (num_nonnulls(session_id, speaking_session_id, build_session_id, squiz_session_id) = 1),
  add constraint ssong_xp_events_squiz_kind_check
    check ((squiz_session_id is not null) = (kind in ('squiz', 'squiz_bonus'))),
  add constraint ssong_xp_events_squiz_session_kind_key unique (squiz_session_id, kind);

-- 5) RLS 와 권한: 새 테이블 셋 모두 정책 없음 + 권한 회수 → 클라이언트 직접 접근 불가 (RPC 안에서만 사용)
alter table public.ssong_squiz_sessions enable row level security;
alter table public.ssong_squiz_results enable row level security;
alter table public.ssong_user_sentences enable row level security;

revoke all on table public.ssong_squiz_sessions from anon, authenticated;
revoke all on table public.ssong_squiz_results from anon, authenticated;
revoke all on table public.ssong_user_sentences from anon, authenticated;

-- 6) 문장 퀴즈 규칙 값 (교체 단위): 정답 XP, 세트 완료 보너스, 하루 상한, 세트 크기.
--    정답 10 / 보너스 20 은 단어 학습(ssong_xp_for)·문장 만들기와 같은 값이다. 문장 복습도 같은 값·같은 상한(합산)을 쓴다.
create function public.ssong_squiz_rules()
returns table (correct_xp int, bonus_xp int, daily_cap int, set_size int)
language sql
immutable
set search_path = ''
as $$
  select 10, 20, 300, 10
$$;

revoke execute on function public.ssong_squiz_rules() from public, anon, authenticated;

-- 7) 오늘(KST) 이미 받은 문장 퀴즈 XP (내부용, 문장 퀴즈 + 문장 복습 합산). 단어·말하기·문장 만들기 XP 는 세지 않는다.
create function public.ssong_squiz_xp_today(p_user_id uuid, p_now timestamptz)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(e.xp), 0)::int
    from public.ssong_xp_events e
   where e.user_id = p_user_id
     and e.kind in ('squiz', 'squiz_bonus')
     and e.created_at >= (((p_now at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul')
     and e.created_at <= p_now
$$;

revoke execute on function public.ssong_squiz_xp_today(uuid, timestamptz) from public, anon, authenticated;

-- 8) 빈칸 문항 만들기 (내부용, 교체 단위). 만들 수 없으면 null.
--    빈칸 단어(정답):
--      - 문장을 공백으로 나눈 조각의 앞뒤 구두점을 뗀 것이 영문자 3글자 이상으로만 된 단어이고,
--      - 같은 언어의 학습 단어(ssong_words.word, 한 단어짜리)와 대소문자 무시하고 철자가 정확히 같고(활용형 추정 없음: apples ≠ apple),
--      - 문장 안에 그 단어가 정확히 한 번만 나올 것(ssong_blank_example 로 빈칸이 정확히 1개 생기는지 확인)
--      - 후보가 여럿이면 단어 레벨이 문장 레벨에 가까운 순, 같으면 무작위
--    오답 보기 3개: 정답 단어와 같은 레벨의 학습 단어 중
--      - 한 단어짜리 영문자 3글자 이상, 정답과 다른 단어(대소문자 무시, 중복 없음)
--      - 정답과 뜻(meaning_ko)이 같지 않을 것 (동의어로 답이 둘 되는 것 방지)
--      - 문장에 이미 나오는 단어가 아닐 것
--      - 정답과 앞부분이 겹치는 형태(한쪽이 다른 쪽으로 시작: eat / eating, use / used)가 아닐 것 (활용형으로 답이 둘 되는 것 방지)
--      무작위로 고른다. 3개를 못 채우면 null(이 문장은 뜻 고르기로 낸다).
--    화면에는 한국어 번역을 함께 보여 줘 문법만으로는 둘 다 맞는 경우를 뜻으로 가르게 한다.
create function public.ssong_squiz_blank(p_sentence_id uuid)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  with s as (
    select * from public.ssong_sentences where id = p_sentence_id
  ),
  toks as (
    select distinct lower(regexp_replace(t.w, '^[^[:alpha:]]+|[^[:alpha:]]+$', '', 'g')) as tok
      from s, unnest(regexp_split_to_array(btrim(s.sentence), '\s+')) as t (w)
  ),
  cand as (
    select w.word, w.meaning_ko, w.level, b.blanked
      from s
      join public.ssong_words w on w.lang = s.lang
     cross join lateral (select public.ssong_blank_example(s.sentence, w.word) as blanked) b
     where w.word ~ '^[A-Za-z]{3,}$'
       and lower(w.word) in (select tok from toks)
       and b.blanked is not null
       and (length(b.blanked) - length(replace(b.blanked, '____', ''))) = 4
     order by abs(w.level - s.level), random()
     limit 1
  ),
  wrong as (
    select coalesce(array_agg(x.word order by x.r), '{}'::text[]) as words
      from (
        select lower(d.word) as word, random() as r
          from cand c
          join s on true
          join public.ssong_words d on d.lang = s.lang and d.level = c.level
         where d.word ~ '^[A-Za-z]{3,}$'
           and lower(d.word) <> lower(c.word)
           and d.meaning_ko <> c.meaning_ko
           and lower(d.word) not in (select tok from toks)
           and not starts_with(lower(d.word), lower(c.word))
           and not starts_with(lower(c.word), lower(d.word))
         group by lower(d.word)
         order by 2
         limit 3
      ) x
  )
  select case
           when cardinality(wr.words) = 3 then
             jsonb_build_object(
               'blank_sentence', c.blanked,
               'word', lower(c.word),
               'choices', to_jsonb(wr.words[1:p.pos] || array[lower(c.word)] || wr.words[p.pos + 1:]),
               'answer', p.pos
             )
         end
    from cand c
   cross join wrong wr
   cross join lateral (select floor(random() * 4)::int as pos) p
$$;

revoke execute on function public.ssong_squiz_blank(uuid) from public, anon, authenticated;

-- 9) 세트 문항 만들기 (내부용). p_ids 순서대로 문항을 만든다.
--    유형: 빈칸을 만들 수 있는 문장 중 무작위로 floor(n / 2) 개를 빈칸, 나머지는 뜻 고르기 (10문항이면 5:5).
--          빈칸을 만들 수 있는 문장이 모자라면 그만큼 뜻 고르기가 늘어난다.
--    뜻 고르기 오답 보기: 같은 언어·같은 레벨의 다른 문장 번역 중 정답 번역과 다르고 서로 다른 것 3개(무작위).
--          후보가 모자라면 보기가 4개보다 적을 수 있다(단어 퀴즈와 같은 방어 규칙). 정답 위치는 무작위.
create function public.ssong_squiz_items(p_ids uuid[])
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_items jsonb;
begin
  with base as (
    select o.ord, s.id, s.lang, s.level, s.sentence, s.translation, public.ssong_squiz_blank(s.id) as blank, random() as r
      from unnest(p_ids) with ordinality as o (id, ord)
      join public.ssong_sentences s on s.id = o.id
  ),
  typed as (
    select b.*,
           case
             when b.blank is not null
                  and row_number() over (order by (b.blank is null), b.r) <= floor(cardinality(p_ids) / 2.0)
               then 'blank'
             else 'meaning'
           end as quiz_type
      from base b
  ),
  meaning as (
    select t.ord, wr.wrong, floor(random() * (cardinality(wr.wrong) + 1))::int as pos
      from typed t
     cross join lateral (
       select coalesce(array_agg(x.translation order by x.r), '{}'::text[]) as wrong
         from (
           select d.translation, random() as r
             from public.ssong_sentences d
            where d.lang = t.lang
              and d.level = t.level
              and d.id <> t.id
              and d.translation <> t.translation
            group by d.translation
            order by 2
            limit 3
         ) x
     ) wr
     where t.quiz_type = 'meaning'
  )
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'sentence_id', t.id,
               'type', t.quiz_type,
               'sentence', t.sentence,
               'translation', t.translation
             )
             || case
                  when t.quiz_type = 'blank' then t.blank
                  else jsonb_build_object(
                         'choices', to_jsonb(m.wrong[1:m.pos] || array[t.translation] || m.wrong[m.pos + 1:]),
                         'answer', m.pos
                       )
                end
             order by t.ord
           ),
           '[]'::jsonb
         )
    into v_items
    from typed t
    left join meaning m on m.ord = t.ord;
  return v_items;
end;
$$;

revoke execute on function public.ssong_squiz_items(uuid[]) from public, anon, authenticated;

-- 10) 시작 응답 (내부용). 답하지 않은 문항에는 정답(정답 번호·뜻 문항의 번역·빈칸 단어·원문)을 넣지 않는다.
-- {status: ok, session_id, kind, resumed, lang, level, purpose, track, filled_from_daily, daily_cap, today_squiz_xp,
--  items: [{ord, type, choices, answered}
--          + meaning: {sentence}            (영어 문장 = 문제)
--          + blank  : {blank_sentence, translation} (빈칸 문장 + 뜻 힌트)
--          + 답한 문항만 {choice, answer, correct, sentence, translation}]}
create function public.ssong_squiz_payload(p_session_id uuid, p_resumed boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', 'ok',
    'session_id', s.id,
    'kind', s.kind,
    'resumed', p_resumed,
    'lang', s.lang,
    'level', s.level,
    'purpose', s.purpose,
    'track', s.track,
    'filled_from_daily', s.filled_from_daily,
    'daily_cap', rules.daily_cap,
    'today_squiz_xp', public.ssong_squiz_xp_today(s.user_id, now()),
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'ord', q.ord,
            'type', q.item ->> 'type',
            'choices', q.item -> 'choices',
            'answered', coalesce(r.answered, false)
          )
          || case when q.item ->> 'type' = 'blank'
                  then jsonb_build_object('blank_sentence', q.item ->> 'blank_sentence',
                                          'translation', q.item ->> 'translation')
                  else jsonb_build_object('sentence', q.item ->> 'sentence')
             end
          || case when r.answered
                  then jsonb_build_object('choice', r.choice, 'answer', (q.item ->> 'answer')::int, 'correct', r.correct,
                                          'sentence', q.item ->> 'sentence', 'translation', q.item ->> 'translation')
                  else '{}'::jsonb
             end
          order by q.ord
        ),
        '[]'::jsonb
      )
      from jsonb_array_elements(s.items) with ordinality as q (item, ord)
      left join public.ssong_squiz_results r on r.session_id = s.id and r.ord = q.ord
    )
  )
  from public.ssong_squiz_sessions s
  cross join public.ssong_squiz_rules() rules
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_squiz_payload(uuid, boolean) from public, anon, authenticated;

-- 11) 답변 응답 (내부용). 답한 뒤에만 정답을 알려 준다.
-- {status, session_id, ord, type, choice, answer, correct, sentence, translation}
create function public.ssong_squiz_answer_result(p_session_id uuid, p_ord int, p_status text)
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
    'type', r.quiz_type,
    'choice', r.choice,
    'answer', (s.items -> (r.ord - 1) ->> 'answer')::int,
    'correct', r.correct,
    'sentence', s.items -> (r.ord - 1) ->> 'sentence',
    'translation', s.items -> (r.ord - 1) ->> 'translation'
  )
  from public.ssong_squiz_sessions s
  join public.ssong_squiz_results r on r.session_id = s.id and r.ord = p_ord
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_squiz_answer_result(uuid, int, text) from public, anon, authenticated;

-- 12) 마감 결과 (내부용). 이미 마감된 세션도 저장된 값으로 같은 모양을 돌려준다.
-- {status, session_id, kind, total, correct, answered, completed,
--  results: [{ord, type, sentence, translation, answered, correct}],
--  xp_sentence, xp_bonus, xp_total, xp_full(상한 없이 받았을 값), capped, daily_cap, today_squiz_xp}
create function public.ssong_squiz_result(p_session_id uuid, p_status text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', p_status,
    'session_id', s.id,
    'kind', s.kind,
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
    'today_squiz_xp', public.ssong_squiz_xp_today(s.user_id, now())
  )
  from public.ssong_squiz_sessions s
  cross join public.ssong_squiz_rules() rules
  cross join lateral (
    select
      count(qr.ord)::int as total,
      count(qr.ord) filter (where qr.correct)::int as correct,
      count(qr.ord) filter (where qr.answered)::int as answered,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'ord', qr.ord,
            'type', qr.quiz_type,
            'sentence', s.items -> (qr.ord - 1) ->> 'sentence',
            'translation', s.items -> (qr.ord - 1) ->> 'translation',
            'answered', qr.answered,
            'correct', qr.correct
          )
          order by qr.ord
        ) filter (where qr.ord is not null),
        '[]'::jsonb
      ) as results
    from public.ssong_squiz_results qr
    where qr.session_id = s.id
  ) r
  cross join lateral (
    select
      coalesce(sum(e.xp) filter (where e.kind = 'squiz'), 0)::int as xp_sentence,
      coalesce(sum(e.xp) filter (where e.kind = 'squiz_bonus'), 0)::int as xp_bonus
    from public.ssong_xp_events e
    where e.squiz_session_id = s.id
  ) x
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_squiz_result(uuid, text) from public, anon, authenticated;

-- 13) 문장 퀴즈 시작 RPC (학습 탭): 서버가 문장을 고르고 문항을 만든다. 레벨·목적은 사용자 학습 설정을 따른다.
-- 결과 status: ok | not_authenticated | not_registered | no_settings | no_content
-- 선정 규칙은 말하기·문장 만들기와 같다:
-- - 한 세트 = ssong_squiz_rules().set_size(10) 문장
-- - 목적 트랙 문장 중 아직 문장 퀴즈로 답하지 않은 문장을 먼저, 그다음 답한 문장. 같은 묶음 안에서는 무작위
-- - 목적 트랙 문장이 세트보다 적으면 같은 레벨 daily 트랙으로 채우고 filled_from_daily = true (여기서도 미시도 우선)
-- - vocab 목적은 트랙 필터 없이 레벨 전체
-- - 설정 변경 뒤에 만든 12시간 이내 미마감 문장 퀴즈 세션이 있으면 그 세션을 다시 돌려준다(resumed = true)
create function public.ssong_start_sentence_quiz()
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
    from public.ssong_squiz_sessions s
   where s.user_id = v_uid
     and s.kind = 'quiz'
     and s.status = 'started'
     and s.created_at > now() - interval '12 hours'
     and s.created_at >= v_settings.updated_at
   order by s.created_at desc
   limit 1;
  if v_session_id is not null then
    return public.ssong_squiz_payload(v_session_id, true);
  end if;

  select r.set_size into v_size from public.ssong_squiz_rules() r;
  v_track := case when v_settings.purpose = 'vocab' then null else v_settings.purpose end;

  select coalesce(array_agg(c.id order by c.rn), '{}'::uuid[]) into v_ids
    from (
      select s.id,
             row_number() over (
               order by exists (
                 select 1 from public.ssong_squiz_results r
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
                   select 1 from public.ssong_squiz_results r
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

  insert into public.ssong_squiz_sessions (user_id, kind, lang, level, purpose, track, filled_from_daily, items)
  values (v_uid, 'quiz', v_settings.lang, v_settings.level, v_settings.purpose, v_track, v_filled,
          public.ssong_squiz_items(v_ids))
  returning id into v_session_id;

  return public.ssong_squiz_payload(v_session_id, false);
end;
$$;

-- 14) 문장 복습 시작 RPC (복습 탭 "문장"): 오늘 복습할 문장으로 세트를 만든다. 문항 유형은 문장 퀴즈와 같다.
-- 결과 status: ok | empty | not_authenticated | not_registered | no_settings
-- 대상·순서는 단어 복습(ssong_start_review)과 같다:
-- - 이 사용자의 문장 복습 상태 중 due_at 이 지난 문장(현재 설정 언어), 상자가 낮은 순 → due_at 이 오래된 순
-- - 한 세트 = ssong_squiz_rules().set_size(10) 문장
-- - 설정 변경 뒤에 만든 12시간 이내 미마감 문장 복습 세션이 있으면 그 세션을 다시 돌려준다(resumed = true)
create function public.ssong_start_sentence_review()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_settings public.ssong_user_settings%rowtype;
  v_size int;
  v_session_id uuid;
  v_ids uuid[];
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
    from public.ssong_squiz_sessions s
   where s.user_id = v_uid
     and s.kind = 'review'
     and s.status = 'started'
     and s.created_at > now() - interval '12 hours'
     and s.created_at >= v_settings.updated_at
   order by s.created_at desc
   limit 1;
  if v_session_id is not null then
    return public.ssong_squiz_payload(v_session_id, true);
  end if;

  select r.set_size into v_size from public.ssong_squiz_rules() r;

  select coalesce(array_agg(c.sentence_id order by c.ord), '{}'::uuid[]) into v_ids
    from (
      select us.sentence_id,
             row_number() over (order by us.box, us.due_at, us.last_answered_at, us.sentence_id) as ord
        from public.ssong_user_sentences us
        join public.ssong_sentences s on s.id = us.sentence_id
       where us.user_id = v_uid
         and s.lang = v_settings.lang
         and us.due_at <= now()
       order by us.box, us.due_at, us.last_answered_at, us.sentence_id
       limit v_size
    ) c;

  if cardinality(v_ids) = 0 then
    return jsonb_build_object('status', 'empty');
  end if;

  insert into public.ssong_squiz_sessions (user_id, kind, lang, level, purpose, track, filled_from_daily, items)
  values (v_uid, 'review', v_settings.lang, v_settings.level, v_settings.purpose, null, false,
          public.ssong_squiz_items(v_ids))
  returning id into v_session_id;

  return public.ssong_squiz_payload(v_session_id, false);
end;
$$;

-- 15) 답변 RPC (문장 퀴즈·문장 복습 공용): 문항 하나에 고른 보기 번호만 받는다. 판정은 서버가 한다.
-- p_ord: 문항 번호(1..세트 크기), p_choice: 보기 번호(0부터)
-- 결과 status: ok | already_answered (+ ssong_squiz_answer_result 필드)
--            | not_authenticated | not_found | invalid_choice | finished | expired
-- - 문항당 한 번만 답한다. 이미 답한 문항은 입력과 상관없이 첫 결과를 그대로 돌려준다(already_answered, 수정 불가).
-- - 범위 밖 번호는 invalid_choice 이고 아무것도 저장하지 않는다.
-- - 마감된 세션의 남은 문항은 finished, 만든 지 12시간이 지난 세션은 expired(이어하기 기간과 같다).
-- - 답하면 문장 복습 상태(ssong_user_sentences)를 단어와 같은 규칙(ssong_srs_next)으로 갱신한다:
--   처음 답한 문장은 상자 0 에서 시작해 맞히면 1(내일), 틀리면 0(바로). 이미 있으면 맞히면 +1(최대 5), 틀리면 0.
create function public.ssong_answer_sentence_quiz(p_session_id uuid, p_ord int, p_choice int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.ssong_squiz_sessions%rowtype;
  v_item jsonb;
  v_sentence_id uuid;
  v_correct boolean;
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
    from public.ssong_squiz_sessions s
   where s.id = p_session_id
     and s.user_id = v_uid
   for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if p_ord is null or p_ord < 1 or p_ord > jsonb_array_length(v_session.items) then
    return jsonb_build_object('status', 'invalid_choice');
  end if;

  if exists (
    select 1 from public.ssong_squiz_results r
     where r.session_id = p_session_id and r.ord = p_ord and r.answered
  ) then
    return public.ssong_squiz_answer_result(p_session_id, p_ord, 'already_answered');
  end if;

  if v_session.status = 'submitted' then
    return jsonb_build_object('status', 'finished');
  end if;
  if v_session.created_at <= v_now - interval '12 hours' then
    return jsonb_build_object('status', 'expired');
  end if;

  v_item := v_session.items -> (p_ord - 1);
  if p_choice is null or p_choice < 0 or p_choice >= jsonb_array_length(v_item -> 'choices') then
    return jsonb_build_object('status', 'invalid_choice');
  end if;

  v_sentence_id := (v_item ->> 'sentence_id')::uuid;
  v_correct := p_choice = (v_item ->> 'answer')::int;

  insert into public.ssong_squiz_results
         (session_id, ord, sentence_id, user_id, quiz_type, answered, correct, choice, answered_at)
  values (p_session_id, p_ord, v_sentence_id, v_uid, v_item ->> 'type', true, v_correct, p_choice, v_now);

  -- 문장 복습 상태: 같은 사용자의 다른 답변과 겹치지 않게 기존 행을 잠근 뒤 간격 계산(ssong_srs_next, 단어와 같은 함수)
  perform 1
     from public.ssong_user_sentences us
    where us.user_id = v_uid
      and us.sentence_id = v_sentence_id
      for update;

  insert into public.ssong_user_sentences as t
         (user_id, sentence_id, box, due_at, correct_count, wrong_count, last_answered_at)
  select v_uid,
         v_sentence_id,
         n.box,
         n.due_at,
         case when v_correct then 1 else 0 end,
         case when v_correct then 0 else 1 end,
         v_now
    from (select 1) one
    left join public.ssong_user_sentences cur on cur.user_id = v_uid and cur.sentence_id = v_sentence_id
   cross join lateral public.ssong_srs_next(coalesce(cur.box, 0), v_correct, v_now) n
  on conflict (user_id, sentence_id) do update
     set box = excluded.box,
         due_at = excluded.due_at,
         correct_count = t.correct_count + excluded.correct_count,
         wrong_count = t.wrong_count + excluded.wrong_count,
         last_answered_at = excluded.last_answered_at;

  return public.ssong_squiz_answer_result(p_session_id, p_ord, 'ok');
end;
$$;

-- 16) 마감 RPC (문장 퀴즈·문장 복습 공용): 세트를 끝내고 XP 를 준다.
-- 결과 status: ok | already_finished (+ ssong_squiz_result 필드) | not_authenticated | not_found
-- - 멱등: 이미 마감된 세션은 저장된 결과를 그대로 돌려준다. XP 는 다시 쌓이지 않는다(유니크 제약으로 이중 방어).
-- - 답하지 않은 문항은 오답(answered = false)으로 기록한다. 복습 상태는 바꾸지 않는다(답한 문항만 갱신 — 단어도 답한 단어만 갱신).
-- - XP: 정답 1개당 10. 세트 완료 보너스 20 은 모든 문항에 답하고 마감했을 때(정오 무관).
-- - 하루 상한 300 (KST, 문장 퀴즈 + 문장 복습 XP 합산): 남은 한도 안에서 보너스 → 정답 XP 순으로 지급(ssong_speaking_award).
--   상한에 닿아 0 이면 XP 기록 행을 만들지 않는다.
create function public.ssong_finish_sentence_quiz(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.ssong_squiz_sessions%rowtype;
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
    from public.ssong_squiz_sessions s
   where s.id = p_session_id
     and s.user_id = v_uid
   for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_session.status = 'submitted' then
    return public.ssong_squiz_result(p_session_id, 'already_finished');
  end if;

  v_completed := (
    select count(*) from public.ssong_squiz_results r where r.session_id = p_session_id and r.answered
  ) = jsonb_array_length(v_session.items);

  -- 답하지 않은 문항 = 오답
  insert into public.ssong_squiz_results
         (session_id, ord, sentence_id, user_id, quiz_type, answered, correct, choice, answered_at)
  select p_session_id, q.ord, (q.item ->> 'sentence_id')::uuid, v_uid, q.item ->> 'type', false, false, null, null
    from jsonb_array_elements(v_session.items) with ordinality as q (item, ord)
   where not exists (select 1 from public.ssong_squiz_results r where r.session_id = p_session_id and r.ord = q.ord);

  select * into v_rules from public.ssong_squiz_rules();
  select count(*) filter (where r.correct)::int into v_correct
    from public.ssong_squiz_results r
   where r.session_id = p_session_id;

  -- XP: 같은 사용자의 문장 퀴즈 마감끼리 하루 상한을 넘지 않게 프로필 행을 잠그고 계산한다
  perform 1 from public.ssong_profiles p where p.user_id = v_uid for update;

  v_used := public.ssong_squiz_xp_today(v_uid, v_now);
  select * into v_award
    from public.ssong_speaking_award(
      v_used,
      v_correct * v_rules.correct_xp,
      case when v_completed then v_rules.bonus_xp else 0 end,
      v_rules.daily_cap
    );

  insert into public.ssong_xp_events (user_id, squiz_session_id, kind, xp, created_at)
  select v_uid, p_session_id, k.kind, k.xp, v_now
    from (values ('squiz', v_award.sentence_xp), ('squiz_bonus', v_award.bonus_xp)) as k (kind, xp)
   where k.xp > 0
  on conflict (squiz_session_id, kind) do nothing;

  update public.ssong_squiz_sessions
     set status = 'submitted',
         completed = v_completed,
         submitted_at = v_now
   where id = p_session_id;

  return public.ssong_squiz_result(p_session_id, 'ok');
end;
$$;

-- 17) 연속 출석 (내부용, 기존 함수 교체: 인자·반환형 동일. 바탕 = 20261217000000 의 정의)
-- 바뀐 점: 출석일에 "문장 퀴즈 또는 문장 복습 세트를 완료(모든 문항 답함)하고 마감한 날(KST)"을 더한다.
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

-- 18) 홈 대시보드 집계 RPC (기존 함수 교체: 인자·반환형 동일, 필드 추가만. 바탕 = 20261217000000 의 정의)
-- 바뀐 점:
--   - review_due_sentences 추가: 오늘 복습할 문장 수(현재 언어, due_at 이 지난 문장). review_due(단어)는 그대로.
--   - 잔디(grass) 칸 숫자에 "그날 문장 퀴즈·문장 복습으로 답한 서로 다른 문장 수"를 더한다. 답하지 않고 마감된 문항은 세지 않는다.
-- today_xp·week_xp 는 원래 모든 XP 기록을 더하므로 문장 퀴즈 XP 가 그대로 포함된다.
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

-- 19) 실행 권한: 클라이언트용 RPC 는 로그인한 사용자(authenticated)만
revoke execute on function public.ssong_start_sentence_quiz() from public, anon;
grant execute on function public.ssong_start_sentence_quiz() to authenticated;
revoke execute on function public.ssong_start_sentence_review() from public, anon;
grant execute on function public.ssong_start_sentence_review() to authenticated;
revoke execute on function public.ssong_answer_sentence_quiz(uuid, int, int) from public, anon;
grant execute on function public.ssong_answer_sentence_quiz(uuid, int, int) to authenticated;
revoke execute on function public.ssong_finish_sentence_quiz(uuid) from public, anon;
grant execute on function public.ssong_finish_sentence_quiz(uuid) to authenticated;
revoke execute on function public.ssong_get_dashboard() from public, anon;
grant execute on function public.ssong_get_dashboard() to authenticated;
