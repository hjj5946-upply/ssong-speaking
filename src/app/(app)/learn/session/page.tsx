import type { Metadata } from "next";
import { StudySession } from "@/features/learn/StudySession";

export const metadata: Metadata = { title: "오늘의 학습" };

export default function LearnSessionPage() {
  return <StudySession />;
}
