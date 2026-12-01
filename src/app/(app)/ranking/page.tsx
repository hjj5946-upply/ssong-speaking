import type { Metadata } from "next";
import { ComingSoon } from "@/features/app/pages";

export const metadata: Metadata = { title: "랭킹" };

export default function RankingPage() {
  return <ComingSoon title="랭킹" body="친구들과 이번 주 학습을 함께 볼 수 있는 공간이 곧 열려요." />;
}
