import type { Metadata } from "next";
import { Welcome } from "@/features/auth/Welcome";

export const metadata: Metadata = { title: "시작하기" };

// 랜딩 [시작하기] 다음: 카카오로 시작 / 게스트로 먼저 해 보기 선택
export default function WelcomePage() {
  return <Welcome />;
}
