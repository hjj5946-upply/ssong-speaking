-- M8-A 정리: 쓰지 않는 문제 만들기 함수 삭제 (D-067)
-- ssong_build_quiz(uuid[]) 는 M2-B(20261208000000) 에서 ssong_build_typed_quiz 로 대체된 뒤 호출처가 없다.
-- 확인: 적용된 마이그레이션을 번호 순서대로 따라간 최종 정의 56개 중 이 함수를 호출하는 ssong_ 함수는 없다.
-- 다른 객체는 건드리지 않는다. CASCADE 를 쓰지 않으므로, 혹시 참조가 남아 있으면 적용이 실패하며 멈춘다(의도).
drop function public.ssong_build_quiz(uuid[]);
