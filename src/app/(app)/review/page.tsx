import type { Metadata } from "next";
import { ReviewTab } from "@/features/app/pages";

export const metadata: Metadata = { title: "복습" };

export default function ReviewPage() {
  return <ReviewTab />;
}
