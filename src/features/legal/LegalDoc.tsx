import Link from "next/link";
import { BackIcon } from "@/components/Icons";

// 약관·방침 문서의 공통 틀(돌아가기, 제목, 시행일, 본문, 다른 문서 링크).
// 본문은 각 페이지가 <h2>/<p>/<ul> 로 직접 쓴다.
type LegalDocProps = {
  title: string;
  /** 시행일 (YYYY-MM-DD) */
  effectiveDate: string;
  /** 짝이 되는 다른 문서 링크 */
  otherDoc: { href: string; label: string };
  children: React.ReactNode;
};

export function LegalDoc({ title, effectiveDate, otherDoc, children }: LegalDocProps) {
  return (
    <main className="container legal">
      <header className="legal-top">
        <Link href="/" className="icon-btn" aria-label="메인으로">
          <BackIcon />
        </Link>
        <h1>{title}</h1>
      </header>
      <p className="muted">시행일: {effectiveDate}</p>

      <div className="legal-body">{children}</div>

      <footer className="center legal-footer">
        <Link href={otherDoc.href} className="small">
          {otherDoc.label}
        </Link>
      </footer>
    </main>
  );
}
