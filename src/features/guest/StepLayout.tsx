"use client";

import Link from "next/link";
import { BackIcon } from "@/components/Icons";

type StepLayoutProps = {
  /** 진행 바 (현재 / 전체) */
  progress: { current: number; total: number; label: string; valueText?: string };
  /** 뒤로 가기 대상. 없으면 버튼을 숨긴다 */
  backHref?: string;
  /** 오른쪽 위 보조 동작 (예: 건너뛰기) */
  headerAction?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  /** 화면 아래쪽 큰 버튼 영역 */
  footer?: React.ReactNode;
};

// 게스트 온보딩 화면 틀: 상단(뒤로·진행 바·보조 동작) → 질문 → 본문 → 하단 버튼
export function StepLayout({
  progress,
  backHref,
  headerAction,
  title,
  description,
  children,
  footer,
}: StepLayoutProps) {
  const percent = Math.round((progress.current / progress.total) * 100);
  return (
    <main className="container step">
      <header className="step-header">
        {backHref ? (
          <Link href={backHref} className="icon-btn" aria-label="뒤로 가기">
            <BackIcon />
          </Link>
        ) : (
          <span className="icon-btn-placeholder" aria-hidden="true" />
        )}
        <div
          className="progress step-progress"
          role="progressbar"
          aria-label={progress.label}
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.current}
          aria-valuetext={progress.valueText ?? `${progress.total}단계 중 ${progress.current}단계`}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
        {headerAction ?? <span className="icon-btn-placeholder" aria-hidden="true" />}
      </header>

      <div className="stack">
        <h1>{title}</h1>
        {description ? <p className="muted">{description}</p> : null}
      </div>

      <div className="step-body">{children}</div>

      {footer ? <div className="step-footer stack">{footer}</div> : null}
    </main>
  );
}
