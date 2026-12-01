import type { Metadata } from "next";
import { PlacementTest } from "@/features/guest/PlacementTest";

export const metadata: Metadata = { title: "짧은 테스트" };

export default function StartTestPage() {
  return <PlacementTest />;
}
