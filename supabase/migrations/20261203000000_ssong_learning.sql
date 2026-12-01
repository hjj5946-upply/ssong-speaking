-- M1-B-1: 로그인 사용자 "오늘의 학습" (단어, 트랙, 학습 세션, 학습 기록)
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE / 정책 / 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. 단어 데이터(시드)는 이 파일에 넣지 않는다.

-- 1) 단어: 콘텐츠 파일(content/words/{lang}/{level}.json)의 key 를 content_key 로 보관한다
create table public.ssong_words (
  id uuid primary key default gen_random_uuid(),
  content_key text not null
    constraint ssong_words_content_key_key unique,
  lang text not null
    constraint ssong_words_lang_check check (lang in ('en', 'ja', 'ko')),
  level smallint not null
    constraint ssong_words_level_range check (level between 0 and 5),
  word text not null,
  meaning_ko text not null,
  example text not null,
  example_ko text not null,
  created_at timestamptz not null default now()
);

create index ssong_words_lang_level_idx on public.ssong_words (lang, level);

-- 2) 단어 트랙(목적별 필터). "단어 공부(vocab)" 목적은 트랙 없이 레벨 전체를 쓴다.
create table public.ssong_word_tracks (
  word_id uuid not null references public.ssong_words (id) on delete cascade,
  track text not null
    constraint ssong_word_tracks_track_check check (track in ('daily', 'travel', 'business', 'exam')),
  primary key (word_id, track)
);

create index ssong_word_tracks_track_idx on public.ssong_word_tracks (track, word_id);

-- 3) 학습 세션: 서버가 고른 단어 목록. 제출 검증(본인 세션의 단어만, 중복 제출 거부)에 쓴다.
create table public.ssong_study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  word_ids uuid[] not null,
  lang text not null,
  level smallint not null,
  purpose text not null,
  filled_from_daily boolean not null default false,
  created_at timestamptz not null default now(),
  submitted_at timestamptz
);

create index ssong_study_sessions_user_idx on public.ssong_study_sessions (user_id, created_at desc);

-- 4) 학습 기록: 단어별 정오답 (M2 복습의 입력). 쓰기는 RPC 로만.
create table public.ssong_study_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  word_id uuid not null references public.ssong_words (id) on delete cascade,
  session_id uuid not null references public.ssong_study_sessions (id) on delete cascade,
  quiz_type text not null default 'meaning_choice'
    constraint ssong_study_logs_quiz_type_check check (quiz_type in ('meaning_choice')),
  is_correct boolean not null,
  answered_at timestamptz not null default now()
);

create index ssong_study_logs_user_word_idx on public.ssong_study_logs (user_id, word_id);
create index ssong_study_logs_user_time_idx on public.ssong_study_logs (user_id, answered_at);

-- 5) RLS: 네 테이블 모두 켠다
alter table public.ssong_words enable row level security;
alter table public.ssong_word_tracks enable row level security;
alter table public.ssong_study_sessions enable row level security;
alter table public.ssong_study_logs enable row level security;

-- 단어·트랙: 로그인 사용자 조회만
create policy ssong_words_select_authenticated
  on public.ssong_words
  for select
  to authenticated
  using (true);

create policy ssong_word_tracks_select_authenticated
  on public.ssong_word_tracks
  for select
  to authenticated
  using (true);

-- 학습 기록: 본인 행 조회만
create policy ssong_study_logs_select_own
  on public.ssong_study_logs
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- 학습 세션: 정책 없음 → 클라이언트 접근 불가 (RPC 안에서만 사용)

-- 테이블 권한 최소화 (Supabase 기본 권한 부여를 이 테이블들에 한해 회수)
revoke all on table public.ssong_words from anon, authenticated;
revoke all on table public.ssong_word_tracks from anon, authenticated;
revoke all on table public.ssong_study_sessions from anon, authenticated;
revoke all on table public.ssong_study_logs from anon, authenticated;
grant select on table public.ssong_words to authenticated;
grant select on table public.ssong_word_tracks to authenticated;
grant select on table public.ssong_study_logs to authenticated;

-- 6) 세션 응답 만들기 (내부용: 클라이언트는 직접 호출할 수 없다)
-- words: 세션 단어(선정 순서대로), distractors: 오답 보기 후보(같은 언어, 레벨이 가까운 순, 최대 40개)
create function public.ssong_session_payload(p_session_id uuid, p_resumed boolean)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', 'ok',
    'session_id', s.id,
    'resumed', p_resumed,
    'filled_from_daily', s.filled_from_daily,
    'lang', s.lang,
    'level', s.level,
    'purpose', s.purpose,
    'words', (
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
    ),
    'distractors', (
      select coalesce(jsonb_agg(jsonb_build_object('meaning', d.meaning_ko, 'level', d.level)), '[]'::jsonb)
      from (
        select w.meaning_ko, w.level
          from public.ssong_words w
         where w.lang = s.lang
           and w.id <> all (s.word_ids)
         order by abs(w.level - s.level), random()
         limit 40
      ) d
    )
  )
  from public.ssong_study_sessions s
  where s.id = p_session_id
$$;

revoke execute on function public.ssong_session_payload(uuid, boolean) from public, anon, authenticated;

-- 7) 학습 시작 RPC: 서버가 신규 단어를 고른다.
-- 결과 jsonb 의 status: ok | not_authenticated | not_registered | no_settings | no_content | exhausted
-- - no_content: 이 언어·레벨의 단어가 ssong_words 에 한 건도 없음 / exhausted: 있지만 모두 학습함
-- - 신규 단어 = 이 사용자가 학습 기록을 한 번도 남기지 않은 단어, 무작위
-- - 목적 트랙 단어가 모자라면 같은 레벨 daily 트랙으로 채우고 filled_from_daily = true
-- - 설정 변경 뒤에 만든 12시간 이내 미제출 세션이 있으면 그 세션을 다시 돌려준다(resumed = true, 새로고침 대응)
-- - p_count 는 1~30 으로 제한 (화면의 DAILY_NEW_WORDS 를 받는다)
create function public.ssong_start_session(p_count int)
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
    -- 이 언어·레벨에 단어가 아예 없으면(학습 기록과 무관) 콘텐츠 준비 중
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
    -- 단어는 있는데 이 사용자가 모두 학습함
    return jsonb_build_object(
      'status', 'exhausted',
      'lang', v_settings.lang,
      'level', v_settings.level,
      'purpose', v_settings.purpose
    );
  end if;

  insert into public.ssong_study_sessions (user_id, word_ids, lang, level, purpose, filled_from_daily)
  values (v_uid, v_ids, v_settings.lang, v_settings.level, v_settings.purpose, v_filled)
  returning id into v_session_id;

  return public.ssong_session_payload(v_session_id, false);
end;
$$;

-- 8) 답안 제출 RPC: 세션 단어 전부의 정오답을 한 번에 저장한다.
-- p_answers: [{"word_id": "<uuid>", "is_correct": true|false}, ...] — 세션 단어와 정확히 같은 집합(각 1회)
-- 결과 jsonb 의 status: ok | not_authenticated | not_found | already_submitted | invalid_answers
-- 주의(M1): 정오답은 클라이언트가 보고한 값이다. 랭킹(M3) 전에 서버 검증으로 바꾼다(docs/06-open-issues.md).
create function public.ssong_submit_answers(p_session_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_word_ids uuid[];
  v_submitted_at timestamptz;
  v_total int;
  v_correct int;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;

  if p_session_id is null or p_answers is null or jsonb_typeof(p_answers) <> 'array' then
    return jsonb_build_object('status', 'invalid_answers');
  end if;

  -- 같은 세션 동시 제출을 막기 위해 행 잠금
  select s.word_ids, s.submitted_at into v_word_ids, v_submitted_at
    from public.ssong_study_sessions s
   where s.id = p_session_id
     and s.user_id = v_uid
   for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_submitted_at is not null then
    return jsonb_build_object('status', 'already_submitted');
  end if;

  -- 원소 형식: {word_id: uuid 문자열, is_correct: boolean}
  if exists (
    select 1
      from jsonb_array_elements(p_answers) e
     where jsonb_typeof(e) <> 'object'
        or jsonb_typeof(e -> 'is_correct') is distinct from 'boolean'
        or jsonb_typeof(e -> 'word_id') is distinct from 'string'
        or (e ->> 'word_id') !~ '^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$'
  ) then
    return jsonb_build_object('status', 'invalid_answers');
  end if;

  -- 세션 단어와 정확히 같은 집합인지 (개수, 중복, 다른 단어)
  v_total := cardinality(v_word_ids);
  if jsonb_array_length(p_answers) <> v_total
     or (select count(distinct (e ->> 'word_id')::uuid) from jsonb_array_elements(p_answers) e) <> v_total
     or exists (
       select 1 from jsonb_array_elements(p_answers) e
        where (e ->> 'word_id')::uuid <> all (v_word_ids)
     ) then
    return jsonb_build_object('status', 'invalid_answers');
  end if;

  insert into public.ssong_study_logs (user_id, word_id, session_id, quiz_type, is_correct)
  select v_uid, (e ->> 'word_id')::uuid, p_session_id, 'meaning_choice', (e ->> 'is_correct')::boolean
    from jsonb_array_elements(p_answers) e;

  update public.ssong_study_sessions
     set submitted_at = now()
   where id = p_session_id;

  select count(*) filter (where (e ->> 'is_correct')::boolean) into v_correct
    from jsonb_array_elements(p_answers) e;

  return jsonb_build_object('status', 'ok', 'correct', v_correct, 'total', v_total);
end;
$$;

-- 실행 권한: 로그인한 사용자(authenticated)만
revoke execute on function public.ssong_start_session(int) from public, anon;
grant execute on function public.ssong_start_session(int) to authenticated;
revoke execute on function public.ssong_submit_answers(uuid, jsonb) from public, anon;
grant execute on function public.ssong_submit_answers(uuid, jsonb) to authenticated;
