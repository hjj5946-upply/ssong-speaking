import type { Metadata } from "next";
import { SpeakingSession } from "@/features/speaking/SpeakingSession";

export const metadata: Metadata = { title: "말하기 연습" };

export default function LearnSpeakingPage() {
  return <SpeakingSession />;
}
