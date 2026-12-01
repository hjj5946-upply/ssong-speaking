import type { Metadata } from "next";
import Link from "next/link";
import { SpeechLab } from "@/features/speech-lab/SpeechLab";

export const metadata: Metadata = { title: "음성 실험실" };

export default function SpeechLabPage() {
  return (
    <>
      <nav className="container" style={{ paddingBottom: 0 }} aria-label="이동">
        <Link href="/">← 홈으로</Link>
      </nav>
      <SpeechLab />
    </>
  );
}
