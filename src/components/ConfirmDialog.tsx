"use client";

import { useEffect, useRef } from "react";

// 확인 팝업. 되돌리기 어려운 동작(친구 삭제 등) 앞에 한 번 묻는다.
// 라이브러리 없이 구현한다: 열리면 확인 버튼에 초점을 주고, Esc 로 닫고, 막을 눌러도 닫힌다.
// 브라우저 기본 confirm() 은 쓰지 않는다(인앱 브라우저에서 막히거나 모양이 들쭉날쭉하다).
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = "취소",
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    confirmRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  return (
    <div className="scrim" onPointerDown={() => onCancel()}>
      {/* 팝업 안을 눌렀을 때는 닫지 않는다 */}
      <div
        className="dialog card"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <p className="dialog-title">{title}</p>
        {description ? <p className="muted">{description}</p> : null}
        <div className="dialog-actions">
          <button type="button" className="btn" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="button" ref={confirmRef} className="btn btn-danger" disabled={busy} onClick={onConfirm}>
            {busy ? "처리하는 중…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
