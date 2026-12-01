// 가입(닉네임) 입력 규칙.
// 화면에서 미리 안내하는 용도이며, 최종 판단은 DB 함수 ssong_register 가 한다.
// 규칙을 바꾸면 supabase/migrations 의 SQL 과 함께 바꾼다.
// 초대 코드 관련 함수·상수는 미사용(초대제 복귀용)으로 남겨 둔다. 자유 가입 전환 후 화면에서 쓰지 않는다.

export const NICKNAME_MIN_LENGTH = 2;
export const NICKNAME_MAX_LENGTH = 12;
/** 미사용(초대제 복귀용) */
export const INVITE_CODE_LENGTH = 10;

// 한글 완성형 / 영문 / 숫자 / 밑줄, 2~12자 (DB 정규식과 같다)
const NICKNAME_PATTERN = /^[가-힣A-Za-z0-9_]{2,12}$/;
const INVITE_CODE_PATTERN = /^[A-Z0-9]+$/;

export type NicknameProblem = "required" | "too_short" | "too_long" | "invalid_chars";
/** 미사용(초대제 복귀용) */
export type InviteCodeProblem = "required" | "invalid_format";

// 앞뒤 공백 제거 (DB 와 같은 처리)
export function normalizeNickname(input: string): string {
  return input.trim();
}

// 닉네임 형식 검사. 문제가 없으면 null.
export function validateNickname(input: string): NicknameProblem | null {
  const nickname = normalizeNickname(input);
  if (nickname.length === 0) return "required";
  if (NICKNAME_PATTERN.test(nickname)) return null;
  if (nickname.length < NICKNAME_MIN_LENGTH) return "too_short";
  if (nickname.length > NICKNAME_MAX_LENGTH) return "too_long";
  return "invalid_chars";
}

/** 미사용(초대제 복귀용) */
// 초대 코드 정규화: 앞뒤 공백 제거 → 대문자 → 하이픈 제거 (DB 와 같은 처리)
export function normalizeInviteCode(input: string): string {
  return input.trim().toUpperCase().replaceAll("-", "");
}

/** 미사용(초대제 복귀용) */
// 초대 코드 형식 검사(정규화 후 기준). 존재·사용 여부는 DB 만 안다.
export function validateInviteCode(input: string): InviteCodeProblem | null {
  const code = normalizeInviteCode(input);
  if (code.length === 0) return "required";
  if (code.length !== INVITE_CODE_LENGTH || !INVITE_CODE_PATTERN.test(code)) return "invalid_format";
  return null;
}

// 카카오 닉네임을 기본값으로 쓸 때: 허용되지 않는 글자를 빼고 최대 길이로 자른다
export function suggestNickname(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(/[^가-힣A-Za-z0-9_]/g, "").slice(0, NICKNAME_MAX_LENGTH);
}

// DB 함수 ssong_register 가 돌려주는 결과 코드 (자유 가입)
export const REGISTER_RESULTS = [
  "ok",
  "not_authenticated",
  "already_registered",
  "invalid_nickname",
  "nickname_taken",
] as const;
export type RegisterResult = (typeof REGISTER_RESULTS)[number];

export function isRegisterResult(value: unknown): value is RegisterResult {
  return typeof value === "string" && (REGISTER_RESULTS as readonly string[]).includes(value);
}

/** 미사용(초대제 복귀용): DB 함수 ssong_redeem_invite(휴면) 가 돌려주는 결과 코드 */
export const REDEEM_RESULTS = [
  "ok",
  "not_authenticated",
  "already_registered",
  "invalid_nickname",
  "nickname_taken",
  "invalid_code",
  "code_used",
] as const;
/** 미사용(초대제 복귀용) */
export type RedeemResult = (typeof REDEEM_RESULTS)[number];

/** 미사용(초대제 복귀용) */
export function isRedeemResult(value: unknown): value is RedeemResult {
  return typeof value === "string" && (REDEEM_RESULTS as readonly string[]).includes(value);
}
