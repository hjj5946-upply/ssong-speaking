-- M2: 복습(간격 반복) + 서버 정답 판정(R-19) + 홈 대시보드 집계
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / ALTER / 정책 / 함수 / 권한과
-- ssong_ 테이블 데이터 INSERT(upsert) 만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. ssong_ 테이블 DELETE / UPDATE 도 없다.
-- 날짜 기준은 한국 시간(Asia/Seoul, UTC+9, 서머타임 없음)이다. 화면의 src/lib/learn/day.ts 와 같은 기준.

-- 1) 사용자별 단어 복습 상태 (상자 0~5). 쓰기는 RPC 로만.
create table public.ssong_user_words (
  user_id uuid not null references auth.users (id) on delete cascade,
  word_id uuid not null references public.ssong_words (id) on delete cascade,
  box smallint not null
    constraint ssong_user_words_box_range check (box between 0 and 5),
  due_at timestamptz not null,
  correct_count int not null default 0
    constraint ssong_user_words_correct_count_check check (correct_count >= 0),
  wrong_count int not null default 0
    constraint ssong_user_words_wrong_count_check check (wrong_count >= 0),
  last_answered_at timestamptz not null,
  primary key (user_id, word_id)
);

create index ssong_user_words_user_due_idx on public.ssong_user_words (user_id, due_at);

alter table public.ssong_user_words enable row level security;

create policy ssong_user_words_select_own
  on public.ssong_user_words
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.ssong_user_words from anon, authenticated;
grant select on table public.ssong_user_words to authenticated;

-- 2) 세션 종류와 서버가 만든 문제(보기·정답) 저장. 세션 테이블은 RPC 전용(클라이언트 접근 불가)이라
--    정답은 여기에만 두고 시작 응답에는 내보내지 않는다.
--    quiz: [{"word_id": uuid, "choices": [뜻, ...], "answer": 정답 보기 번호(0부터)}] (문제 순서대로)
--    기존 세션은 kind = 'new', quiz = null (M2 이전 세션: 이어하기·제출 대상에서 빠진다)
alter table public.ssong_study_sessions
  add column kind text not null default 'new'
    constraint ssong_study_sessions_kind_check check (kind in ('new', 'review')),
  add column quiz jsonb;

-- 3) 학습 기록에 사용자가 고른 보기 번호를 남긴다 (M2 이전 기록은 null)
alter table public.ssong_study_logs
  add column choice smallint
    constraint ssong_study_logs_choice_check check (choice is null or choice >= 0);

-- 4) 복습 간격 계산 (교체 단위). FSRS 등으로 바꿀 때 이 함수만 바꾼다.
-- 상자: 맞히면 +1(최대 5), 틀리면 0. 간격: 0=바로(다음 복습 세트), 1=1일, 2=3일, 3=7일, 4=14일, 5=30일.
-- 1일 이상은 한국 날짜 기준: p_now 가 속한 한국 날짜 + 간격일의 0시(KST)부터 복습 대상이 된다.
create function public.ssong_srs_next(p_box int, p_is_correct boolean, p_now timestamptz)
returns table (box smallint, due_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select
    n.b::smallint,
    case
      when n.b = 0 then p_now
      else (((p_now at time zone 'Asia/Seoul')::date + (array[1, 3, 7, 14, 30])[n.b])::timestamp)
           at time zone 'Asia/Seoul'
    end
  from (
    select case
             when p_is_correct then least(greatest(coalesce(p_box, 0), 0) + 1, 5)
             else 0
           end as b
  ) n
$$;

revoke execute on function public.ssong_srs_next(int, boolean, timestamptz) from public, anon, authenticated;

-- 5) 문제 만들기 (내부용): 단어마다 뜻 고르기 4지선다.
-- 오답 보기는 같은 언어의 다른 뜻 중 레벨이 가까운 순(같으면 무작위), 정답과 같은 뜻·중복 뜻은 제외.
-- 정답 위치와 문제 순서는 무작위. 후보가 모자라면 보기가 4개보다 적을 수 있다.
create function public.ssong_build_quiz(p_word_ids uuid[])
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('word_id', q.id, 'choices', to_jsonb(q.choices), 'answer', q.pos)
      order by q.r
    ),
    '[]'::jsonb
  )
  from (
    select
      w.id,
      random() as r,
      p.pos,
      wr.wrong[1:p.pos] || array[w.meaning_ko] || wr.wrong[p.pos + 1:] as choices
    from unnest(p_word_ids) as u (id)
    join public.ssong_words w on w.id = u.id
    cross join lateral (
      select coalesce(array_agg(c.meaning_ko order by c.dist, c.r), '{}'::text[]) as wrong
      from (
        select d.meaning_ko, min(abs(d.level - w.level)) as dist, random() as r
          from public.ssong_words d
         where d.lang = w.lang
           and d.meaning_ko <> w.meaning_ko
         group by d.meaning_ko
         order by 2, 3
         limit 3
      ) c
    ) wr
    cross join lateral (
      select floor(random() * (cardinality(wr.wrong) + 1))::int as pos
    ) p
  ) q
$$;

revoke execute on function public.ssong_build_quiz(uuid[]) from public, anon, authenticated;

-- 6) 세션 응답 (내부용, 기존 함수 교체: 인자·반환형 동일)
-- - words: 새 단어 세션의 카드(뜻·예문 포함). 복습 세션은 빈 배열(뜻을 먼저 보여 주지 않는다)
-- - questions: [{word_id, word, choices}] — 정답 표시 없음
-- - distractors 는 더 이상 내보내지 않는다(보기는 서버가 만든다)
create or replace function public.ssong_session_payload(p_session_id uuid, p_resumed boolean)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', 'ok',
    'kind', s.kind,
    'session_id', s.id,
    'resumed', p_resumed,
    'filled_from_daily', s.filled_from_daily,
    'lang', s.lang,
    'level', s.level,
    'purpose', s.purpose,
    'words', case when s.kind = 'new' then (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', w.id,
            'word', w.word,
            'meaning', w.meaning_ko,
            'example', w.example,
            'example_ko', w.example_ko,
            'level', w.level
          )
          order by o.ord
        ),
        '[]'::jsonb
      )
      from unnest(s.word_ids) with ordinality as o (id, ord)
      join public.ssong_words w on w.id = o.id
    ) else '[]'::jsonb end,
    'questions', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'word_id', w.id,
            'word', w.word,
            'choices', q.item -> 'choices'
          )
          order by q.ord
        ),
        '[]'::jsonb
      )
      from jsonb_array_elements(s.quiz) with ordinality as q (item, ord)
      join public.ssong_words w on w.id = (q.item ->> 'word_id')::uuid
    )
  )
  from public.ssong_study_sessions s
  where s.id = p_session_id
$$;

-- 7) 제출 결과 (내부용): 문제 순서대로 판정·정답·현재 복습 상태
-- results: [{word_id, word, meaning, choice, answer, is_correct, box, due_at}]
-- 문제 정보가 없는 M2 이전 세션은 total 0, correct 0, results [] (null 을 돌려주지 않는다)
create function public.ssong_session_result(p_session_id uuid, p_status text)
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
    'results', r.results
  )
  from public.ssong_study_sessions s
  cross join lateral (
    -- 집계만 있는 서브쿼리라 문제가 0개여도 한 행이 나온다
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
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_session_payload(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.ssong_session_result(uuid, text) from public, anon, authenticated;

-- 8) 새 단어 학습 시작 RPC (기존 함수 교체: 인자·반환형 동일)
-- 바뀐 점: 이어하기는 새 단어 세션(kind = 'new')이면서 문제가 저장된 세션만, 새 세션은 문제를 함께 저장.
-- 그 밖의 선정 규칙(신규 = 학습 기록 없는 단어, 트랙 → daily 채움, no_content / exhausted)은 그대로.
create or replace function public.ssong_start_session(p_count int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_settings public.ssong_user_settings%rowtype;
  v_count int;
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

  v_count := least(greatest(coalesce(p_count, 10), 1), 30);

  -- 이어하기
  select s.id into v_session_id
    from public.ssong_study_sessions s
   where s.user_id = v_uid
     and s.kind = 'new'
     and s.quiz is not null
     and s.submitted_at is null
     and s.created_at > now() - interval '12 hours'
     and s.created_at >= v_settings.updated_at
   order by s.created_at desc
   limit 1;
  if v_session_id is not null then
    return public.ssong_session_payload(v_session_id, true);
  end if;

  v_track := case when v_settings.purpose = 'vocab' then null else v_settings.purpose end;

  select coalesce(array_agg(c.id), '{}'::uuid[]) into v_ids
    from (
      select w.id
        from public.ssong_words w
       where w.lang = v_settings.lang
         and w.level = v_settings.level
         and (v_track is null
              or exists (select 1 from public.ssong_word_tracks t where t.word_id = w.id and t.track = v_track))
         and not exists (select 1 from public.ssong_study_logs l where l.user_id = v_uid and l.word_id = w.id)
       order by random()
       limit v_count
    ) c;

  if cardinality(v_ids) < v_count and v_track is not null and v_track <> 'daily' then
    select coalesce(array_agg(c.id), '{}'::uuid[]) into v_fill
      from (
        select w.id
          from public.ssong_words w
         where w.lang = v_settings.lang
           and w.level = v_settings.level
           and exists (select 1 from public.ssong_word_tracks t where t.word_id = w.id and t.track = 'daily')
           and not exists (select 1 from public.ssong_study_logs l where l.user_id = v_uid and l.word_id = w.id)
           and w.id <> all (v_ids)
         order by random()
         limit v_count - cardinality(v_ids)
      ) c;
    if cardinality(v_fill) > 0 then
      v_ids := v_ids || v_fill;
      v_filled := true;
    end if;
  end if;

  if cardinality(v_ids) = 0 then
    if not exists (
      select 1 from public.ssong_words w
       where w.lang = v_settings.lang
         and w.level = v_settings.level
    ) then
      return jsonb_build_object(
        'status', 'no_content',
        'lang', v_settings.lang,
        'level', v_settings.level,
        'purpose', v_settings.purpose
      );
    end if;
    return jsonb_build_object(
      'status', 'exhausted',
      'lang', v_settings.lang,
      'level', v_settings.level,
      'purpose', v_settings.purpose
    );
  end if;

  insert into public.ssong_study_sessions (user_id, kind, word_ids, quiz, lang, level, purpose, filled_from_daily)
  values (v_uid, 'new', v_ids, public.ssong_build_quiz(v_ids), v_settings.lang, v_settings.level,
          v_settings.purpose, v_filled)
  returning id into v_session_id;

  return public.ssong_session_payload(v_session_id, false);
end;
$$;

-- 9) 복습 시작 RPC
-- 결과 status: ok | empty | not_authenticated | not_registered | no_settings
-- - 대상: 이 사용자의 복습 상태 중 due_at 이 지난 단어(현재 설정 언어), 상자가 낮은 순 → due_at 이 오래된 순
-- - 한 세트 p_count 개(1~30으로 제한, 화면은 10을 보낸다)
-- - 설정 변경 뒤에 만든 12시간 이내 미제출 복습 세션이 있으면 그 세션을 다시 돌려준다(resumed = true)
create function public.ssong_start_review(p_count int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_settings public.ssong_user_settings%rowtype;
  v_count int;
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

  v_count := least(greatest(coalesce(p_count, 10), 1), 30);

  -- 이어하기
  select s.id into v_session_id
    from public.ssong_study_sessions s
   where s.user_id = v_uid
     and s.kind = 'review'
     and s.quiz is not null
     and s.submitted_at is null
     and s.created_at > now() - interval '12 hours'
     and s.created_at >= v_settings.updated_at
   order by s.created_at desc
   limit 1;
  if v_session_id is not null then
    return public.ssong_session_payload(v_session_id, true);
  end if;

  select coalesce(array_agg(c.word_id order by c.ord), '{}'::uuid[]) into v_ids
    from (
      select uw.word_id,
             row_number() over (order by uw.box, uw.due_at, uw.last_answered_at, uw.word_id) as ord
        from public.ssong_user_words uw
        join public.ssong_words w on w.id = uw.word_id
       where uw.user_id = v_uid
         and w.lang = v_settings.lang
         and uw.due_at <= now()
       order by uw.box, uw.due_at, uw.last_answered_at, uw.word_id
       limit v_count
    ) c;

  if cardinality(v_ids) = 0 then
    return jsonb_build_object('status', 'empty');
  end if;

  insert into public.ssong_study_sessions (user_id, kind, word_ids, quiz, lang, level, purpose, filled_from_daily)
  values (v_uid, 'review', v_ids, public.ssong_build_quiz(v_ids), v_settings.lang, v_settings.level,
          v_settings.purpose, false)
  returning id into v_session_id;

  return public.ssong_session_payload(v_session_id, false);
end;
$$;

-- 10) 답안 제출 RPC (기존 함수 교체: 인자 (uuid, jsonb)·반환형 jsonb 동일, 답안 형식과 응답이 바뀐다)
-- p_answers: [{"word_id": "<uuid>", "choice": 보기 번호(0부터 정수)}, ...] — 세션 문제와 정확히 같은 집합(각 1회)
-- 서버가 저장된 정답과 비교해 판정하고, 학습 기록과 복습 상태(ssong_user_words)를 함께 저장한다.
-- 결과 status:
--   ok                 새로 저장함 (+ kind, total, correct, results)
--   already_submitted  이미 제출된 세션. 기록은 다시 쓰지 않고 저장된 결과를 돌려준다
--   not_found          세션이 없거나 남의 세션
--   expired            M2 이전에 만든 세션(문제 정보 없음) — 제출할 수 없다
--   invalid_answers    형식 오류, 단어 집합 불일치, 없는 보기 번호
--   not_authenticated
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

  update public.ssong_study_sessions
     set submitted_at = v_now
   where id = p_session_id;

  return public.ssong_session_result(p_session_id, 'ok');
end;
$$;

-- 11) 홈 대시보드 집계 RPC (읽기 전용)
-- 결과: {status, lang, today, today_words, review_due, learned_words, levels, grass_start, grass}
-- - today: 한국 날짜, today_words: 오늘(KST 0시 이후) 학습·복습한 서로 다른 단어 수
-- - review_due: 지금 복습할 단어 수(현재 설정 언어), learned_words: 학습한 단어 수(현재 설정 언어)
-- - levels: [{level, learned, total}] Lv0~5 (현재 설정 언어)
-- - grass: 최근 12주(grass_start = 11주 전 월요일 ~ 오늘) 날짜별 학습한 서로 다른 단어 수, 0인 날은 빠진다
create function public.ssong_get_dashboard()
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
    )
  );
end;
$$;

-- 12) 실행 권한: 클라이언트용 RPC 는 로그인한 사용자(authenticated)만
-- (ssong_start_session, ssong_submit_answers 는 create or replace 라 기존 권한이 그대로 유지된다. 확인 차원에서 다시 적는다)
revoke execute on function public.ssong_start_session(int) from public, anon;
grant execute on function public.ssong_start_session(int) to authenticated;
revoke execute on function public.ssong_submit_answers(uuid, jsonb) from public, anon;
grant execute on function public.ssong_submit_answers(uuid, jsonb) to authenticated;
revoke execute on function public.ssong_start_review(int) from public, anon;
grant execute on function public.ssong_start_review(int) to authenticated;
revoke execute on function public.ssong_get_dashboard() from public, anon;
grant execute on function public.ssong_get_dashboard() to authenticated;

-- 13) 기존 학습 기록으로 복습 상태 채우기 (ssong_user_words INSERT/upsert 만)
-- 기록을 시간 순서대로 ssong_srs_next 에 다시 넣는다. 기존 기록은 지우거나 바꾸지 않는다.
-- 예) 맞힌 단어: 상자 1, 학습한 한국 날짜 + 1일 0시부터 복습 / 틀린 단어: 상자 0, 바로 복습
do $$
declare
  r record;
begin
  for r in
    select l.user_id, l.word_id, l.is_correct, l.answered_at
      from public.ssong_study_logs l
     order by l.answered_at, l.id
  loop
    insert into public.ssong_user_words as t
           (user_id, word_id, box, due_at, correct_count, wrong_count, last_answered_at)
    select r.user_id,
           r.word_id,
           n.box,
           n.due_at,
           case when r.is_correct then 1 else 0 end,
           case when r.is_correct then 0 else 1 end,
           r.answered_at
      from public.ssong_srs_next(
             coalesce(
               (select uw.box from public.ssong_user_words uw where uw.user_id = r.user_id and uw.word_id = r.word_id),
               0
             ),
             r.is_correct,
             r.answered_at
           ) n
    on conflict (user_id, word_id) do update
       set box = excluded.box,
           due_at = excluded.due_at,
           correct_count = t.correct_count + excluded.correct_count,
           wrong_count = t.wrong_count + excluded.wrong_count,
           last_answered_at = excluded.last_answered_at;
  end loop;
end;
$$;
