import type { Metadata } from "next";
import { Onboarding } from "@/features/auth/Onboarding";

export const metadata: Metadata = { title: "가입하기" };

export default function OnboardingPage() {
  return <Onboarding />;
}
