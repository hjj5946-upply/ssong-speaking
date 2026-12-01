import type { Metadata } from "next";
import { Home } from "@/features/app/Home";

export const metadata: Metadata = { title: "홈" };

export default function HomePage() {
  return <Home />;
}
