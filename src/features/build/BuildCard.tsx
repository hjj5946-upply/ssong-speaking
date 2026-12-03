"use client";

import Link from "next/link";
import { BlocksIcon } from "@/components/Icons";

// 학습 탭의 "문장 만들기" 카드
export function BuildCard() {
  return (
    <section className="card" aria-labelledby="build-title">
      <h2 id="build-title" className="row">
        <BlocksIcon aria-hidden="true" />
        <span>문장 만들기</span>
      </h2>
      <p className="muted">한국어 뜻을 보고 섞인 영어 단어를 순서대로 눌러 문장 10개를 만들어요. 소리 없이도 할 수 있어요.</p>
      <p className="muted small">문장 만들기 XP는 하루 300 XP까지 받을 수 있어요.</p>
      <Link href="/learn/build/" className="btn btn-brand btn-block btn-lg">
        문장 만들기 시작
      </Link>
    </section>
  );
}
