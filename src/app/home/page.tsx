import type { Metadata } from "next";
import { TempHome } from "@/features/auth/TempHome";

export const metadata: Metadata = { title: "홈" };

export default function HomePage() {
  return <TempHome />;
}
