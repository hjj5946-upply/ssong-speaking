-- M5-A: R-25 해결 — 단어·단어 트랙 테이블을 로그인 사용자가 직접 읽지 못하게 한다
-- 공유 Supabase 프로젝트이므로 ssong_ 접두어 객체의 정책 / 권한만 건드린다 (CLAUDE.md 8. 공유 DB 규칙).
-- 다른 객체에 대한 DROP / ALTER / TRUNCATE / DELETE 는 없다. 데이터는 넣거나 지우지 않는다.
--
-- 왜: ssong_words 는 M1 부터 `using (true)` 정책 + authenticated SELECT 권한이었다.
--     문제의 word_id 만 알면 REST 로 w.word / meaning_ko / example 을 그대로 읽을 수 있어
--     뜻 고르기·단어 고르기·예문 빈칸의 정답을 우회할 수 있었다(R-25).
-- 어떻게: 정책과 권한을 함께 회수한다. RLS 는 켜 둔 채 정책을 0개로 만들어 두 겹으로 막는다.
--     앞으로 단어를 읽는 길은 SECURITY DEFINER 함수뿐이다
--     (ssong_start_session / ssong_start_review / ssong_session_payload / ssong_session_result /
--      ssong_build_question / ssong_build_typed_quiz / ssong_get_dashboard — 모두 이미 SECURITY DEFINER 이고
--      내부 함수는 authenticated 실행 권한이 없다).
-- 문장(ssong_sentences / ssong_sentence_tracks)은 M4 에서 처음부터 같은 규칙이라 손댈 것이 없다.
-- ssong_build_quiz 는 이번에 건드리지 않는다(DROP 은 별도 승인 사항).

-- 1) 조회 정책 회수 (M1 의 ssong_words_select_authenticated / ssong_word_tracks_select_authenticated)
drop policy if exists ssong_words_select_authenticated on public.ssong_words;
drop policy if exists ssong_word_tracks_select_authenticated on public.ssong_word_tracks;

-- 2) 테이블 권한 회수: anon / authenticated 는 두 테이블에 아무 권한도 갖지 않는다
revoke all on table public.ssong_words from anon, authenticated;
revoke all on table public.ssong_word_tracks from anon, authenticated;

-- 3) RLS 는 계속 켜 둔다 (권한이 다시 생겨도 정책이 없으면 한 행도 보이지 않는다)
alter table public.ssong_words enable row level security;
alter table public.ssong_word_tracks enable row level security;
