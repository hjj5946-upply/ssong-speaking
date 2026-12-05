-- M9-B-2: 홈 "오늘의 학습" 체크리스트용 읽기 전용 집계 RPC
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 CREATE 와 그 함수의 권한만 포함한다 (CLAUDE.md 8. 공유 DB 규칙).
-- 새 테이블·새 열을 만들지 않고, 기존 함수도 교체하지 않는다(추가만). 쓰기(insert/update/delete)는 없다.
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다.
--
-- 판정 기준은 모두 KST(Asia/Seoul) "오늘"(그날 0시 이후)이다. 서버가 판정하고 화면은 표시만 한다(D-018).
-- XP·연속 출석 규칙은 건드리지 않는다. 체크리스트는 완료 표시뿐이고 보너스 XP 가 없다(D-075).
--
-- 항목 4개와 완료 조건:
--   1) review        복습 대상(단어 + 문장 합산)이 0개이거나, 오늘 복습 세트(단어 또는 문장)를 1회 이상 마감
--   2) new_words     오늘 새 단어 학습 세트(ssong_study_sessions.kind = 'new')를 1회 이상 마감
--   3) sentence_quiz 오늘 문장 퀴즈 세트(ssong_squiz_sessions.kind = 'quiz')를 1회 이상 마감
--   4) speak_build   오늘 말하기 또는 문장 만들기 세트를 1회 이상 마감(둘 중 하나로 충분)
-- 응답에는 user_id 를 넣지 않는다.

create function public.ssong_get_today_progress()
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
  v_from timestamptz;
  v_due int;
  v_review boolean;
  v_new_words boolean;
  v_sentence_quiz boolean;
  v_speak_build boolean;
  v_done int;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'not_authenticated');
  end if;

  if not exists (select 1 from public.ssong_profiles where user_id = v_uid) then
    return jsonb_build_object('status', 'not_registered');
  end if;

  select coalesce((select s.lang from public.ssong_user_settings s where s.user_id = v_uid), 'en') into v_lang;
  v_today := (v_now at time zone 'Asia/Seoul')::date;
  v_from := (v_today::timestamp at time zone 'Asia/Seoul');

  -- 복습 대상 = 단어 + 문장 합산. ssong_get_dashboard 의 review_due·review_due_sentences 와 같은 계산식(현재 배우는 언어)
  v_due := (
    select count(*)
      from public.ssong_user_words uw
      join public.ssong_words w on w.id = uw.word_id
     where uw.user_id = v_uid
       and w.lang = v_lang
       and uw.due_at <= v_now
  ) + (
    select count(*)
      from public.ssong_user_sentences us
      join public.ssong_sentences s on s.id = us.sentence_id
     where us.user_id = v_uid
       and s.lang = v_lang
       and us.due_at <= v_now
  );

  -- 1) 복습: 틀린 항목은 바로 다시 나오므로 세트를 끝낸 뒤에도 대상이 남을 수 있다.
  --    그래서 "대상 0개" 만으로는 부족하고 "오늘 마감" 조건이 함께 필요하다.
  v_review := v_due = 0
    or exists (
      select 1
        from public.ssong_study_sessions t
       where t.user_id = v_uid
         and t.kind = 'review'
         and t.submitted_at >= v_from
    )
    or exists (
      select 1
        from public.ssong_squiz_sessions q
       where q.user_id = v_uid
         and q.kind = 'review'
         and q.status = 'submitted'
         and q.submitted_at >= v_from
    );

  -- 2) 새 단어
  v_new_words := exists (
    select 1
      from public.ssong_study_sessions t
     where t.user_id = v_uid
       and t.kind = 'new'
       and t.submitted_at >= v_from
  );

  -- 3) 문장 퀴즈(새 문장). 문장 복습(kind = 'review')은 1) 복습 항목에 들어가므로 여기서 세지 않는다
  v_sentence_quiz := exists (
    select 1
      from public.ssong_squiz_sessions q
     where q.user_id = v_uid
       and q.kind = 'quiz'
       and q.status = 'submitted'
       and q.submitted_at >= v_from
  );

  -- 4) 말하기·문장 만들기 (둘 중 하나라도 마감하면 완료)
  v_speak_build := exists (
    select 1
      from public.ssong_speaking_sessions p
     where p.user_id = v_uid
       and p.status = 'submitted'
       and p.submitted_at >= v_from
  ) or exists (
    select 1
      from public.ssong_build_sessions b
     where b.user_id = v_uid
       and b.status = 'submitted'
       and b.submitted_at >= v_from
  );

  v_done := v_review::int + v_new_words::int + v_sentence_quiz::int + v_speak_build::int;

  return jsonb_build_object(
    'status', 'ok',
    'today', v_today,
    'done', v_done,
    'total', 4,
    'all_done', v_done = 4,
    'review_due', v_due,
    'items', jsonb_build_array(
      jsonb_build_object('key', 'review', 'done', v_review),
      jsonb_build_object('key', 'new_words', 'done', v_new_words),
      jsonb_build_object('key', 'sentence_quiz', 'done', v_sentence_quiz),
      jsonb_build_object('key', 'speak_build', 'done', v_speak_build)
    )
  );
end;
$$;

-- 실행 권한: 로그인한 사용자(authenticated)만. anon 과 PUBLIC 은 실행할 수 없다
revoke execute on function public.ssong_get_today_progress() from public, anon;
grant execute on function public.ssong_get_today_progress() to authenticated;
