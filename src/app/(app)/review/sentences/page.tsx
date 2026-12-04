import type { Metadata } from "next";
import { SentenceQuizSession } from "@/features/sentence-quiz/SentenceQuizSession";

export const metadata: Metadata = { title: "문장 복습" };

export default function ReviewSentencesPage() {
  return <SentenceQuizSession kind="review" />;
}
