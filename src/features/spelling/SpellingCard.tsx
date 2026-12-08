"use client";

import Link from "next/link";
import { PencilIcon } from "@/components/Icons";

// 학습 탭의 "철자 쓰기" 카드
export function SpellingCard() {
  return (
    <section className="card" aria-labelledby="spelling-title">
      <h2 id="spelling-title" className="row">
        <PencilIcon aria-hidden="true" />
        <span>철자 쓰기</span>
      </h2>
      <p className="muted">
        한국어 뜻을 보고 영어 단어 10개를 직접 써 봐요. 배운 단어 중 아직 헷갈리는 단어가 먼저 나와요. 소리 없이도 할 수
        있어요.
      </p>
      <p className="muted small">철자 쓰기 XP는 하루 300 XP까지 받을 수 있어요. 복습 일정에는 영향을 주지 않는 연습이에요.</p>
      <Link href="/learn/spelling/" className="btn btn-brand btn-block btn-lg">
        철자 쓰기 시작
      </Link>
    </section>
  );
}
