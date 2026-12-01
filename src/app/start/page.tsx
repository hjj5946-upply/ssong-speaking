import type { Metadata } from "next";
import { LanguageStep } from "@/features/guest/steps";

export const metadata: Metadata = { title: "시작하기" };

// 게스트 온보딩 1단계: 배울 언어
export default function StartPage() {
  return <LanguageStep />;
}
