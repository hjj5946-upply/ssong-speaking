import type { Metadata } from "next";
import { ComingSoon } from "@/features/app/pages";

export const metadata: Metadata = { title: "복습" };

export default function ReviewPage() {
  return <ComingSoon title="복습" body="틀린 단어를 잊을 때쯤 다시 보여 주는 복습이 곧 열려요." />;
}
