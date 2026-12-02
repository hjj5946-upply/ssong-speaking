import type { Metadata } from "next";
import { ReviewSession } from "@/features/learn/StudySession";

export const metadata: Metadata = { title: "복습" };

export default function ReviewSessionPage() {
  return <ReviewSession />;
}
