-- 퀴즈 유형 추가 (M2-B): 뜻 → 영어 단어(word_choice), 예문 빈칸(sentence_blank). 기존 뜻 고르기(meaning_choice)는 그대로.
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / ALTER / 함수 / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. ssong_ 테이블 데이터 INSERT / UPDATE / DELETE 도 없다.
-- 바뀌지 않는 것: 판정 방식(고른 보기 번호 = 저장된 정답 번호), XP(ssong_xp_for), 복습 간격(ssong_srs_next), 출석·랭킹.
--
-- 세션 문제(ssong_study_sessions.quiz) 원소 형식:
--   {"word_id": uuid, "type": 유형, "choices": [보기...], "answer": 정답 보기 번호(0부터), "sentence": 빈칸 예문(sentence_blank 만)}
--   이 마이그레이션 이전에 만든 세션의 원소에는 type 이 없다 → 어디서든 meaning_choice 로 처리한다.

-- 1) 학습 기록의 퀴즈 유형 허용 값 확장 (기존 행은 모두 meaning_choice 라 그대로 통과)
alter table public.ssong_study_logs
  drop constraint ssong_study_logs_quiz_type_check,
  add constraint ssong_study_logs_quiz_type_check
    check (quiz_type in ('meaning_choice', 'word_choice', 'sentence_blank'));

-- 2) 유형 선택 (교체 단위). 비율 상수는 이 함수의 weights 에만 둔다. 규칙을 바꿀 때 이 함수만 바꾼다.
--    p_kind: 'new' | 'review', p_box: 복습 상자(새 단어는 무시), p_blank_ok: 예문 빈칸을 만들 수 있는지,
--    p_r: [0, 1) 난수(호출하는 쪽이 random() 을 넘긴다. 테스트는 고정값으로 경계를 확인한다).
--    - 새 단어 세트: meaning_choice 40 / word_choice 30 / sentence_blank 30
--    - 복습 상자 0~1: meaning_choice 70 / word_choice 15 / sentence_blank 15 (뜻 고르기 위주)
--    - 복습 상자 2 이상: 세 유형 같은 비율
--    빈칸을 만들 수 없는 단어는 sentence_blank 를 빼고 남은 유형의 비율대로 다시 나눈다.
create function public.ssong_pick_quiz_type(p_kind text, p_box int, p_blank_ok boolean, p_r double precision)
returns text
language sql
immutable
set search_path = ''
as $$
  with weights (kind, box_min, box_max, ord, quiz_type, weight) as (
    values
      ('new',    0, 5, 1, 'meaning_choice', 40),
      ('new',    0, 5, 2, 'word_choice',    30),
      ('new',    0, 5, 3, 'sentence_blank', 30),
      ('review', 0, 1, 1, 'meaning_choice', 70),
      ('review', 0, 1, 2, 'word_choice',    15),
      ('review', 0, 1, 3, 'sentence_blank', 15),
      ('review', 2, 5, 1, 'meaning_choice', 1),
      ('review', 2, 5, 2, 'word_choice',    1),
      ('review', 2, 5, 3, 'sentence_blank', 1)
  ),
  usable as (
    select w.ord, w.quiz_type,
           sum(w.weight) over (order by w.ord) as upto,
           sum(w.weight) over () as total
      from weights w
     where w.kind = p_kind
       and least(greatest(coalesce(p_box, 0), 0), 5) between w.box_min and w.box_max
       and (coalesce(p_blank_ok, false) or w.quiz_type <> 'sentence_blank')
  )
  select coalesce(
    (select u.quiz_type
       from usable u
      where u.upto > least(greatest(coalesce(p_r, 0), 0), 0.999999) * u.total
      order by u.ord
      limit 1),
    'meaning_choice'
  )
$$;

revoke execute on function public.ssong_pick_quiz_type(text, int, boolean, double precision) from public, anon, authenticated;

-- 3) 예문 빈칸 (내부용): 예문에 단어가 철자 그대로(대소문자 무시, 단어 단위) 있으면 그 부분을 모두 "____" 로 바꾼다.
--    없으면 null (활용형은 추정하지 않는다: apple → apples 는 null).
--    단어 경계: 앞뒤가 글자·숫자·아포스트로피·하이픈이 아닐 것 (apple ≠ pineapple, can ≠ can't, check ≠ check-in).
--    단어는 글자·숫자·공백·' ’ . - 로만 된 경우만 다룬다(그 밖의 기호가 있으면 null).
--    단어 속 기호는 [x] 로 감싸 정규식 특수문자로 해석되지 않게 한다.
create function public.ssong_blank_example(p_example text, p_word text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when p_word ~ '^[[:alpha:][:digit:] ''’.-]+$' and p_example ~* x.pat
             then regexp_replace(p_example, x.pat, '____', 'gi')
         end
    from (
      select '(?<![[:alnum:]''’-])'
             || regexp_replace(p_word, '([^[:alnum:] ])', '[\1]', 'g')
             || '(?![[:alnum:]''’-])' as pat
    ) x
$$;

revoke execute on function public.ssong_blank_example(text, text) from public, anon, authenticated;

-- 4) 문제 하나 만들기 (내부용): 유형별 4지선다. 후보가 모자라면 보기가 4개보다 적을 수 있다(기존과 같음).
--    - meaning_choice: 보기 = 뜻. 오답은 같은 언어의 다른 뜻(정답과 같은 뜻 제외, 뜻 중복 제외) — 기존 ssong_build_quiz 와 같다.
--    - word_choice / sentence_blank: 보기 = 영어 단어. 오답은 같은 언어의 다른 단어
--      (정답과 같은 단어 제외·대소문자 무시 중복 제외, 정답과 뜻이 같은 단어도 제외해 정답이 둘이 되지 않게 한다).
--    오답은 레벨이 가까운 순(같으면 무작위), 정답 위치는 무작위.
--    sentence_blank 는 빈칸 예문을 함께 저장한다(단어 내용이 나중에 바뀌어도 세션 안에서는 같은 문제).
--    빈칸을 만들 수 없는데 sentence_blank 를 요청하면 word_choice 로 만든다(방어용, 보통은 선택 단계에서 걸러진다).
create function public.ssong_build_question(p_word_id uuid, p_type text)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'word_id', w.id,
           'type', t.quiz_type,
           'choices', to_jsonb(wr.wrong[1:p.pos] || array[t.right_value] || wr.wrong[p.pos + 1:]),
           'answer', p.pos
         )
         || case when t.quiz_type = 'sentence_blank'
                 then jsonb_build_object('sentence', t.sentence)
                 else '{}'::jsonb end
    from public.ssong_words w
   cross join lateral (
     select b.sentence,
            case
              when p_type = 'sentence_blank' and b.sentence is null then 'word_choice'
              when p_type in ('word_choice', 'sentence_blank') then p_type
              else 'meaning_choice'
            end as quiz_type
       from (select public.ssong_blank_example(w.example, w.word) as sentence) b
   ) t0
   cross join lateral (
     select t0.quiz_type,
            t0.sentence,
            case when t0.quiz_type = 'meaning_choice' then w.meaning_ko else w.word end as right_value
   ) t
   cross join lateral (
     select coalesce(array_agg(c.value order by c.dist, c.r), '{}'::text[]) as wrong
       from (
         select min(d.value) as value, min(abs(d.level - w.level)) as dist, random() as r
           from (
             select dd.level,
                    case when t.quiz_type = 'meaning_choice' then dd.meaning_ko else dd.word end as value,
                    case when t.quiz_type = 'meaning_choice' then dd.meaning_ko else lower(dd.word) end as dedupe_key
               from public.ssong_words dd
              where dd.lang = w.lang
                and dd.meaning_ko <> w.meaning_ko
                and (t.quiz_type = 'meaning_choice' or lower(dd.word) <> lower(w.word))
           ) d
          group by d.dedupe_key
          order by 2, 3
          limit 3
       ) c
   ) wr
   cross join lateral (
     select floor(random() * (cardinality(wr.wrong) + 1))::int as pos
   ) p
   where w.id = p_word_id
$$;

revoke execute on function public.ssong_build_question(uuid, text) from public, anon, authenticated;

-- 5) 세트 문제 만들기 (내부용): 단어마다 유형을 고르고(ssong_pick_quiz_type) 문제를 만든 뒤 순서를 섞는다.
--    복습은 그 사용자의 현재 상자(ssong_user_words.box)로 유형 비율을 정한다.
--    기존 ssong_build_quiz(uuid[]) 는 이 마이그레이션 이후 호출하는 곳이 없다(삭제는 하지 않는다).
create function public.ssong_build_typed_quiz(p_user_id uuid, p_word_ids uuid[], p_kind text)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.ssong_build_question(w.id, t.quiz_type) order by random()), '[]'::jsonb)
    from unnest(p_word_ids) as u (id)
    join public.ssong_words w on w.id = u.id
    left join public.ssong_user_words uw on uw.user_id = p_user_id and uw.word_id = w.id
   cross join lateral (
     select public.ssong_pick_quiz_type(
              p_kind,
              uw.box,
              public.ssong_blank_example(w.example, w.word) is not null,
              random()
            ) as quiz_type
   ) t
$$;

revoke execute on function public.ssong_build_typed_quiz(uuid, uuid[], text) from public, anon, authenticated;

-- 6) 세션 응답 (내부용, 기존 함수 교체: 인자·반환형 동일)
-- 바뀐 점: questions 원소에 type 과 유형별 문제 내용. 정답 번호는 여전히 내보내지 않는다.
--   meaning_choice: {word_id, type, word, choices}                 (보기 = 뜻)
--   word_choice:    {word_id, type, meaning, choices}              (보기 = 영어 단어. 단어 자체는 내보내지 않는다)
--   sentence_blank: {word_id, type, sentence, sentence_ko, choices} (빈칸 예문 + 예문 번역. 단어·원문 예문은 내보내지 않는다)
-- type 이 없는 이전 세션의 문제는 meaning_choice 로 내보낸다(이어하기 호환).
-- words(새 단어 카드)는 그대로: 카드에서 단어·뜻을 먼저 보여 주는 흐름이라 기존처럼 함께 보낸다.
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
          jsonb_build_object('word_id', w.id, 'type', t.quiz_type)
          || case t.quiz_type
               when 'word_choice' then jsonb_build_object('meaning', w.meaning_ko)
               when 'sentence_blank' then jsonb_build_object(
                 'sentence', q.item ->> 'sentence',
                 'sentence_ko', w.example_ko
               )
               else jsonb_build_object('word', w.word)
             end
          || jsonb_build_object('choices', q.item -> 'choices')
          order by q.ord
        ),
        '[]'::jsonb
      )
      from jsonb_array_elements(s.quiz) with ordinality as q (item, ord)
      join public.ssong_words w on w.id = (q.item ->> 'word_id')::uuid
      cross join lateral (select coalesce(q.item ->> 'type', 'meaning_choice') as quiz_type) t
    )
  )
  from public.ssong_study_sessions s
  where s.id = p_session_id
$$;

-- 7) 새 단어 학습 시작 RPC (기존 함수 교체: 인자·반환형 동일)
-- 바뀐 점: 새 세션의 문제를 ssong_build_typed_quiz(유형 섞기)로 만든다. 선정·이어하기 규칙은 M2 와 같다.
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
  values (v_uid, 'new', v_ids, public.ssong_build_typed_quiz(v_uid, v_ids, 'new'), v_settings.lang, v_settings.level,
          v_settings.purpose, v_filled)
  returning id into v_session_id;

  return public.ssong_session_payload(v_session_id, false);
end;
$$;

-- 8) 복습 시작 RPC (기존 함수 교체: 인자·반환형 동일)
-- 바뀐 점: 새 세션의 문제를 ssong_build_typed_quiz(상자별 유형 비율)로 만든다. 선정·이어하기 규칙은 M2 와 같다.
create or replace function public.ssong_start_review(p_count int)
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
  values (v_uid, 'review', v_ids, public.ssong_build_typed_quiz(v_uid, v_ids, 'review'), v_settings.lang, v_settings.level,
          v_settings.purpose, false)
  returning id into v_session_id;

  return public.ssong_session_payload(v_session_id, false);
end;
$$;

-- 9) 답안 제출 RPC (기존 함수 교체: 인자 (uuid, jsonb)·반환형 jsonb 동일)
-- 바뀐 점: 학습 기록의 quiz_type 에 문제의 실제 유형을 저장한다(type 이 없는 이전 세션은 meaning_choice).
-- 판정(고른 번호 = 저장된 정답 번호), 복습 상태, XP 는 M3 와 같다.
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
         coalesce(q ->> 'type', 'meaning_choice'),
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

-- 10) 실행 권한 (create or replace 한 함수는 기존 권한이 유지된다. 확인 차원에서 다시 적는다)
revoke execute on function public.ssong_session_payload(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.ssong_start_session(int) from public, anon;
grant execute on function public.ssong_start_session(int) to authenticated;
revoke execute on function public.ssong_start_review(int) from public, anon;
grant execute on function public.ssong_start_review(int) to authenticated;
revoke execute on function public.ssong_submit_answers(uuid, jsonb) from public, anon;
grant execute on function public.ssong_submit_answers(uuid, jsonb) to authenticated;
