"use client";

import { useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import {
  NICKNAME_MAX_LENGTH,
  isRegisterResult,
  normalizeNickname,
  suggestNickname,
  validateNickname,
  type NicknameProblem,
  type RegisterResult,
} from "@/lib/auth/signup";
import { getSupabase } from "@/lib/supabase/client";
import { migrateGuestAfterRegister } from "@/features/guest/migrate";
import { useAuth } from "./AuthProvider";
import { LoadingScreen, ProfileErrorScreen } from "./components";
import { useAuthGate } from "./useAuthGate";

const NICKNAME_MESSAGE: Record<NicknameProblem, string> = {
  required: "닉네임을 입력해 주세요.",
  too_short: "닉네임은 2자 이상이어야 해요.",
  too_long: `닉네임은 ${NICKNAME_MAX_LENGTH}자까지 쓸 수 있어요.`,
  invalid_chars: "닉네임에는 한글, 영문, 숫자, 밑줄(_)만 쓸 수 있어요. 띄어쓰기도 안 돼요.",
};

type Field = "nickname" | "form";

// DB 결과 코드 → 어느 칸의 어떤 안내인지
const REGISTER_MESSAGE: Record<Exclude<RegisterResult, "ok">, { field: Field; text: string }> = {
  invalid_nickname: { field: "nickname", text: NICKNAME_MESSAGE.invalid_chars },
  nickname_taken: { field: "nickname", text: "이미 누가 쓰고 있는 닉네임이에요. 다른 닉네임을 골라 주세요." },
  already_registered: { field: "form", text: "이미 가입이 끝난 계정이에요. 잠시 후 홈으로 이동해요." },
  not_authenticated: { field: "form", text: "로그인이 풀렸어요. 다시 로그인해 주세요." },
};

type Errors = Partial<Record<Field, string>>;

// 카카오 닉네임(Supabase 가 user_metadata 에 담아 줌)을 기본값으로
function kakaoNickname(user: User): string {
  const meta = user.user_metadata as Record<string, unknown>;
  for (const key of ["name", "nickname", "preferred_username", "full_name", "user_name"]) {
    const value = meta[key];
    if (typeof value === "string" && value.trim()) return suggestNickname(value);
  }
  return "";
}

export function Onboarding() {
  const { state, profileError } = useAuthGate("/onboarding/");
  const { signOut } = useAuth();

  if (profileError) return <ProfileErrorScreen />;
  if (state.status !== "signedIn" || state.profile.status !== "none") return <LoadingScreen />;

  return <OnboardingForm key={state.user.id} user={state.user} onSignOut={signOut} />;
}

function OnboardingForm({ user, onSignOut }: { user: User; onSignOut: () => Promise<void> }) {
  const { reloadProfile } = useAuth();
  const [nickname, setNickname] = useState(() => kakaoNickname(user));
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nicknameProblem = validateNickname(nickname);
    setErrors(nicknameProblem ? { nickname: NICKNAME_MESSAGE[nicknameProblem] } : {});
    if (nicknameProblem) return;

    const supabase = getSupabase();
    if (!supabase) {
      setErrors({ form: "로그인 설정이 아직 준비되지 않았어요." });
      return;
    }

    setSubmitting(true);
    // 최종 판단은 DB 함수가 한다 (닉네임 형식·중복, 가입 여부)
    const { data, error } = await supabase.rpc("ssong_register", {
      p_nickname: normalizeNickname(nickname),
    });

    if (error || !isRegisterResult(data)) {
      if (error) console.warn("가입 요청 실패", error.message);
      setSubmitting(false);
      setErrors({ form: "가입 요청이 실패했어요. 인터넷 연결을 확인하고 다시 시도해 주세요." });
      return;
    }

    if (data === "ok" || data === "already_registered") {
      if (data === "already_registered") setErrors({ form: REGISTER_MESSAGE.already_registered.text });
      // 새 가입이면 게스트 때 고른 언어·목적·수준을 서버로 옮긴다 (실패해도 가입은 진행, 홈에서 재시도)
      if (data === "ok") await migrateGuestAfterRegister();
      // 프로필이 생겼으므로 다시 읽으면 홈으로 이동한다
      await reloadProfile();
      return;
    }

    const message = REGISTER_MESSAGE[data];
    setSubmitting(false);
    setErrors({ [message.field]: message.text });
  };

  return (
    <main className="container">
      <header className="stack">
        <h1>거의 다 됐어요!</h1>
        <p className="muted">친구들에게 보일 닉네임을 정해 주세요.</p>
      </header>

      <form className="card stack" onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor="nickname">닉네임</label>
          <input
            id="nickname"
            name="nickname"
            className="input"
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            autoComplete="nickname"
            maxLength={NICKNAME_MAX_LENGTH + 4}
            aria-invalid={errors.nickname ? true : undefined}
            aria-describedby={errors.nickname ? "nickname-error" : "nickname-help"}
          />
          {errors.nickname ? (
            <p id="nickname-error" role="alert" className="field-error">
              {errors.nickname}
            </p>
          ) : (
            <p id="nickname-help" className="muted small">
              2~{NICKNAME_MAX_LENGTH}자, 한글·영문·숫자·밑줄(_). 다른 사람과 겹칠 수 없어요.
            </p>
          )}
        </div>

        {errors.form ? (
          <p role="alert" className="notice notice-error">
            {errors.form}
          </p>
        ) : null}

        <button type="submit" className="btn btn-brand btn-block" disabled={submitting}>
          {submitting ? "확인하는 중…" : "가입 완료"}
        </button>
      </form>

      <button type="button" className="btn btn-block" onClick={() => void onSignOut()}>
        로그아웃
      </button>
    </main>
  );
}
