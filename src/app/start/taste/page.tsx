import type { Metadata } from "next";
import { Taste } from "@/features/guest/Taste";

export const metadata: Metadata = { title: "맛보기" };

export default function StartTastePage() {
  return <Taste />;
}
