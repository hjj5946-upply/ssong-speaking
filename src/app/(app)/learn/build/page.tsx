import type { Metadata } from "next";
import { BuildSession } from "@/features/build/BuildSession";

export const metadata: Metadata = { title: "문장 만들기" };

export default function LearnBuildPage() {
  return <BuildSession />;
}
