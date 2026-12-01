import type { Metadata } from "next";
import { LevelStep } from "@/features/guest/steps";

export const metadata: Metadata = { title: "수준 고르기" };

export default function StartLevelPage() {
  return <LevelStep />;
}
