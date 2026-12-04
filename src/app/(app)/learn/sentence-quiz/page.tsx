import type { Metadata } from "next";
import { SentenceQuizSession } from "@/features/sentence-quiz/SentenceQuizSession";

export const metadata: Metadata = { title: "문장 퀴즈" };

export default function LearnSentenceQuizPage() {
  return <SentenceQuizSession kind="quiz" />;
}
