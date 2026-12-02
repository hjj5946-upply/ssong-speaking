import type { Metadata } from "next";
import { RankingTab } from "@/features/ranking/RankingTab";

export const metadata: Metadata = { title: "랭킹" };

export default function RankingPage() {
  return <RankingTab />;
}
