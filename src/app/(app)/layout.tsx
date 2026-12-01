"use client";

import { AppShell } from "@/features/app/AppShell";

// 로그인·가입을 마친 사용자 영역 (URL 에는 (app) 이 붙지 않는다)
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
