"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  DEFAULT_THEME_SETTING,
  THEME_CHANGE_EVENT,
  applyTheme,
  readThemeSetting,
  saveThemeSetting,
  type ThemeSetting,
} from "@/lib/theme";

const OPTIONS: { value: ThemeSetting; label: string }[] = [
  { value: "light", label: "라이트" },
  { value: "dark", label: "다크" },
  { value: "system", label: "시스템" },
];

function subscribe(callback: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function ThemeToggle() {
  const setting = useSyncExternalStore(subscribe, readThemeSetting, () => DEFAULT_THEME_SETTING);

  // "시스템" 선택 중에는 기기의 라이트/다크 변경을 따라간다
  useEffect(() => {
    if (setting !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [setting]);

  return (
    <div role="radiogroup" aria-label="화면 테마" className="segmented">
      {OPTIONS.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name="theme"
            value={option.value}
            checked={setting === option.value}
            onChange={() => saveThemeSetting(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
