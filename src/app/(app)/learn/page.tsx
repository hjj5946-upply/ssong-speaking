import type { Metadata } from "next";
import { LearnTab } from "@/features/app/pages";

export const metadata: Metadata = { title: "학습" };

export default function LearnPage() {
  return <LearnTab />;
}
