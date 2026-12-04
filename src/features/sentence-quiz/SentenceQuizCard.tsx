"use client";

import Link from "next/link";
import { CheckIcon } from "@/components/Icons";

// 학습 탭의 "문장 퀴즈" 카드
export function SentenceQuizCard() {
  return (
    <section className="card" aria-labelledby="squiz-title">
      <h2 id="squiz-title" className="row">
        <CheckIcon aria-hidden="true" />
        <span>문장 퀴즈</span>
      </h2>
      <p className="muted">
        문장 10개의 뜻을 고르고 빈칸에 들어갈 단어를 골라요. 틀린 문장은 복습 탭에서 다시 나와요. 소리 없이도 할 수
        있어요.
      </p>
      <p className="muted small">문장 퀴즈·문장 복습 XP는 합쳐서 하루 300 XP까지 받을 수 있어요.</p>
      <Link href="/learn/sentence-quiz/" className="btn btn-brand btn-block btn-lg">
        문장 퀴즈 시작
      </Link>
    </section>
  );
}
