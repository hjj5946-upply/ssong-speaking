"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { BookIcon, HomeIcon, RepeatIcon, TrophyIcon, UserIcon } from "@/components/Icons";
import type { Profile } from "@/features/auth/AuthProvider";
import { LoadingScreen, ProfileErrorScreen } from "@/features/auth/components";
import { useRequireAuth } from "@/features/auth/useAuthGate";
import { loadSettingsAndMigrateGuest, type SettingsLoad } from "@/features/guest/migrate";
import type { UserSettings } from "@/lib/settings/settings";
import { BrandLogo } from "@/components/BrandLogo";

// 로그인·가입을 마친 사용자 영역(홈/학습/복습/랭킹/내 정보) 공통 틀.
// - 비로그인·가입 전이면 랜딩/닉네임 화면으로 (useRequireAuth)
// - 서버 학습 설정을 한 번 읽어(게스트 값 이관 포함) 하위 화면에 나눠 준다
// - 서버 설정도 게스트 값도 없으면 설정 화면으로 보낸다 (R-16 예비안)
// - 주요 메뉴 5개: 모바일은 하단 탭, PC(넓은 화면)는 왼쪽 사이드바. 학습 세션 중과 첫 설정 중에는 숨긴다.

export const SETTINGS_ROUTE = "/me/settings/";

type AppContextValue = {
  user: User;
  profile: Profile;
  settings: SettingsLoad | null; // null = 읽는 중
  reloadSettings: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp 은 AppShell 안에서만 쓸 수 있어요");
  return value;
}

/** 설정이 준비된 화면에서 쓰는 값 (없으면 null) */
export function useReadySettings(): UserSettings | null {
  const { settings } = useApp();
  return settings?.status === "ready" ? settings.settings : null;
}

const TABS = [
  { href: "/home/", label: "홈", icon: <HomeIcon /> },
  { href: "/learn/", label: "학습", icon: <BookIcon /> },
  { href: "/review/", label: "복습", icon: <RepeatIcon /> },
  { href: "/ranking/", label: "랭킹", icon: <TrophyIcon /> },
  { href: "/me/", label: "내 정보", icon: <UserIcon /> },
] as const;

// usePathname 은 끝의 / 가 없을 수 있다
function normalize(path: string): string {
  return path.endsWith("/") ? path : `${path}/`;
}

// 같은 마크업을 CSS 로 모바일=하단 탭, PC=왼쪽 사이드바로 배치한다 (globals.css 의 .tabbar)
function MainNav({ pathname }: { pathname: string }) {
  return (
    <nav className="tabbar" aria-label="주요 메뉴">
      <Link href="/" className="tabbar-brand">
        <BrandLogo height={30} />
        쏭스피킹
      </Link>
      {TABS.map((tab) => {
        const active = pathname.startsWith(tab.href);
        return (
          <Link key={tab.href} href={tab.href} className="tab" aria-current={active ? "page" : undefined}>
            {tab.icon}
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { state, allowed, profileError } = useRequireAuth();
  if (profileError) return <ProfileErrorScreen />;
  if (!allowed || state.status !== "signedIn" || state.profile.status !== "ready") return <LoadingScreen />;
  return (
    <SignedInShell key={state.user.id} user={state.user} profile={state.profile.profile}>
      {children}
    </SignedInShell>
  );
}

function SignedInShell({ user, profile, children }: { user: User; profile: Profile; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = normalize(usePathname() ?? "/");
  const [settings, setSettings] = useState<SettingsLoad | null>(null);

  const reloadSettings = useCallback(async () => {
    setSettings(await loadSettingsAndMigrateGuest(user.id));
  }, [user.id]);

  useEffect(() => {
    let alive = true;
    loadSettingsAndMigrateGuest(user.id).then((result) => {
      if (alive) setSettings(result);
    });
    return () => {
      alive = false;
    };
  }, [user.id]);

  const needsSettings = settings?.status === "ready" && settings.settings === null;
  const onSettingsPage = pathname === SETTINGS_ROUTE;

  useEffect(() => {
    if (needsSettings && !onSettingsPage) router.replace(SETTINGS_ROUTE);
  }, [needsSettings, onSettingsPage, router]);

  const value = useMemo(() => ({ user, profile, settings, reloadSettings }), [user, profile, settings, reloadSettings]);

  if (settings === null || (needsSettings && !onSettingsPage)) return <LoadingScreen />;

  const inSession =
    pathname.startsWith("/learn/session/") ||
    pathname.startsWith("/learn/speaking/") ||
    pathname.startsWith("/learn/build/") ||
    pathname.startsWith("/learn/sentence-quiz/") ||
    pathname.startsWith("/learn/spelling/") ||
    pathname.startsWith("/review/session/") ||
    pathname.startsWith("/review/sentences/");
  const showTabs = !inSession && !needsSettings;
  return (
    <AppContext.Provider value={value}>
      <div className={showTabs ? "app with-tabs" : "app"}>{children}</div>
      {showTabs ? <MainNav pathname={pathname} /> : null}
    </AppContext.Provider>
  );
}
