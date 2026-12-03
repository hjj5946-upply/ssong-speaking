// 학습·복습 설정값 (한 곳에서만 관리). 서버는 받은 값을 1~30 범위로 제한한다.
export const DAILY_NEW_WORDS = 10;
/** 복습 한 세트 최대 단어 수 (ssong_start_review 에 보낸다) */
export const REVIEW_SET_SIZE = 10;
// 보기 수(4개)와 오답 보기 고르기는 서버(ssong_build_typed_quiz)가 정한다(M2-B, 서버 정답 판정).
// M2 의 ssong_build_quiz 는 호출처가 없어 삭제했다(20261221000000, D-067).
/** 지금 지원하는 퀴즈 유형 (ssong_study_logs.quiz_type) */
export const QUIZ_TYPE = "meaning_choice";
