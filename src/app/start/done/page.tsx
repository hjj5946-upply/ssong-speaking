import type { Metadata } from "next";
import { GuestDone } from "@/features/guest/GuestDone";

export const metadata: Metadata = { title: "다음에 만나요" };

export default function StartDonePage() {
  return <GuestDone />;
}
