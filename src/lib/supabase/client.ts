import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// 화면 코드에서 쓰는 환경변수는 공개용 두 개뿐이다. (DATABASE_URL 등 서버용 값은 여기서 절대 참조하지 않는다)
// NEXT_PUBLIC_* 는 빌드 시점에 값이 박히므로 정적 문자열로 직접 읽어야 한다.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isSupabaseConfigured = SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0;

// 설정이 비어 있을 때 개발 중에 보여 줄 안내 (값 자체는 노출하지 않는다)
export const supabaseConfigHint =
  "NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY 가 비어 있어요. .env.local 에 값을 넣고 개발 서버를 다시 시작해 주세요.";

let client: SupabaseClient | null = null;

// 브라우저 전용 단일 인스턴스. 설정이 없으면 null (앱은 죽지 않고 안내를 띄운다).
export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (typeof window === "undefined") return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        flowType: "pkce",
        persistSession: true,
        autoRefreshToken: true,
        // OAuth 복귀 코드는 /auth/callback/ 에서 직접 교환한다 (오류를 화면에 보여 주기 위해)
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}
