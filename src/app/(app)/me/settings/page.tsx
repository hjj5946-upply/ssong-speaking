import type { Metadata } from "next";
import { SettingsPage } from "@/features/app/pages";

export const metadata: Metadata = { title: "학습 설정" };

export default function MeSettingsRoute() {
  return <SettingsPage />;
}
