import type { Metadata } from "next";
import { AuthCallback } from "@/features/auth/AuthCallback";

export const metadata: Metadata = { title: "로그인" };

// 카카오(OAuth) 로그인 후 돌아오는 주소. Supabase Redirect URLs 에 등록해야 한다.
export default function AuthCallbackPage() {
  return <AuthCallback />;
}
