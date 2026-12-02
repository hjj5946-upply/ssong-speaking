"use client";

import Link from "next/link";
import { MicIcon } from "@/components/Icons";

// 학습 탭의 "말하기 연습" 카드
export function SpeakingCard() {
  return (
    <section className="card" aria-labelledby="speaking-title">
      <h2 id="speaking-title" className="row">
        <MicIcon aria-hidden="true" />
        <span>말하기 연습</span>
      </h2>
      <p className="muted">문장 10개를 듣고 따라 말해요. 마이크를 쓸 수 없으면 소리 내어 읽고 스스로 평가해요.</p>
      <p className="muted small">말하기 XP는 하루 300 XP까지 받을 수 있어요.</p>
      <Link href="/learn/speaking/" className="btn btn-brand btn-block btn-lg">
        말하기 시작
      </Link>
    </section>
  );
}
