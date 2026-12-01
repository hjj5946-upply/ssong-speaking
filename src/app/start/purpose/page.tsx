import type { Metadata } from "next";
import { PurposeStep } from "@/features/guest/steps";

export const metadata: Metadata = { title: "학습 목적" };

export default function StartPurposePage() {
  return <PurposeStep />;
}
