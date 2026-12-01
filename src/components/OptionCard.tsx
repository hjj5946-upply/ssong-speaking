"use client";

import { CheckIcon } from "./Icons";

// 선택 카드 (라디오 그룹의 한 항목)
export function OptionCard({
  selected,
  disabled = false,
  onSelect,
  children,
}: {
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      className="option-card"
      onClick={onSelect}
    >
      <span className="option-card-body">{children}</span>
      <span className="option-card-check" aria-hidden="true">
        {selected ? <CheckIcon /> : null}
      </span>
    </button>
  );
}
