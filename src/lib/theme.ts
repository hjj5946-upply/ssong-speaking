export type ThemeSetting = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "ssong:theme";
export const THEME_CHANGE_EVENT = "ssong:theme-change";
export const DEFAULT_THEME_SETTING: ThemeSetting = "light";

// 브라우저 주소창/상태바 색 (배경 토큰과 같은 값)
export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: "#fffbf0",
  dark: "#15131a",
};

export function isThemeSetting(value: unknown): value is ThemeSetting {
  return value === "light" || value === "dark" || value === "system";
}

export function readThemeSetting(): ThemeSetting {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeSetting(stored) ? stored : DEFAULT_THEME_SETTING;
  } catch {
    return DEFAULT_THEME_SETTING;
  }
}

export function resolveTheme(setting: ThemeSetting): ResolvedTheme {
  if (setting === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return setting;
}

// 화면에 테마를 적용한다 (data-theme, theme-color 메타)
export function applyTheme(setting: ThemeSetting): void {
  const resolved = resolveTheme(setting);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.themeSetting = setting;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLORS[resolved]);
}

export function saveThemeSetting(setting: ThemeSetting): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, setting);
  } catch {
    // 저장이 막혀 있어도(사생활 보호 모드 등) 현재 화면에는 적용한다
  }
  applyTheme(setting);
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

// 첫 렌더 전에 실행되어 테마 깜빡임을 막는 인라인 스크립트.
// 위 함수들과 같은 규칙을 유지해야 한다 (기본값 light).
export const themeInitScript = `(function(){var s='light';try{var v=localStorage.getItem('${THEME_STORAGE_KEY}');if(v==='light'||v==='dark'||v==='system')s=v;}catch(e){}
var d=s==='dark'||(s==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
var t=d?'dark':'light';var r=document.documentElement;r.dataset.theme=t;r.dataset.themeSetting=s;
var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',t==='dark'?'${THEME_COLORS.dark}':'${THEME_COLORS.light}');})();`;
