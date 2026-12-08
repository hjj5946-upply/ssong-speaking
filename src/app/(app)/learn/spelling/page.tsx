import type { Metadata } from "next";
import { SpellingSession } from "@/features/spelling/SpellingSession";

export const metadata: Metadata = { title: "철자 쓰기" };

export default function LearnSpellingPage() {
  return <SpellingSession />;
}
