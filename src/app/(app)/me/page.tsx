import type { Metadata } from "next";
import { MePage } from "@/features/app/pages";

export const metadata: Metadata = { title: "내 정보" };

export default function MeRoute() {
  return <MePage />;
}
