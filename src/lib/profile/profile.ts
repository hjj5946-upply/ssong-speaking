// M5-B 프로필: 아바타 목록·색·모양, 닉네임 변경·아바타 저장 응답 해석, 안내 문구 (순수 함수).
// 검증·쿨다운·허용 목록의 최종 판단은 모두 서버(SQL)가 한다. 여기서는 응답 모양 확인과 표시용 값만 만든다.
// 아바타 목록은 서버 ssong_avatar_keys() 와 같은 순서·같은 값이어야 한다(화면이 격자를 그려야 해서 목록이 양쪽에 있다).
import { koreanDateLabel, kstDayNumber } from "@/lib/learn/day";
import { NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH } from "@/lib/auth/signup";

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ---- 아바타 ----

/** 색 4종 (디자인 토큰 조합. 새 hex 없음 — docs/04-design-system.md) */
export const AVATAR_COLORS = ["lemon", "violet", "tangerine", "rose"] as const;
export type AvatarColor = (typeof AVATAR_COLORS)[number];

/** 모양 3종 (단순 도형) */
export const AVATAR_SHAPES = ["round", "square", "drop"] as const;
export type AvatarShape = (typeof AVATAR_SHAPES)[number];

/** 서버 ssong_avatar_keys() 와 같은 12개 (색 4 x 모양 3, 색 우선 정렬) */
export const AVATAR_KEYS = [
  "a01",
  "a02",
  "a03",
  "a04",
  "a05",
  "a06",
  "a07",
  "a08",
  "a09",
  "a10",
  "a11",
  "a12",
] as const;
export type AvatarKey = (typeof AVATAR_KEYS)[number];

/** 기본 아바타 (서버 열 기본값과 같다. 비로그인·값이 깨진 경우에도 이것을 쓴다) */
export const DEFAULT_AVATAR_KEY: AvatarKey = "a01";

export function isAvatarKey(value: unknown): value is AvatarKey {
  return typeof value === "string" && (AVATAR_KEYS as readonly string[]).includes(value);
}

/** 모르는 값·null 이면 기본 아바타 */
export function avatarKeyOf(value: unknown): AvatarKey {
  return isAvatarKey(value) ? value : DEFAULT_AVATAR_KEY;
}

const COLOR_LABEL: Record<AvatarColor, string> = {
  lemon: "노랑",
  violet: "보라",
  tangerine: "주황",
  rose: "분홍",
};

const SHAPE_LABEL: Record<AvatarShape, string> = {
  round: "동그라미",
  square: "네모",
  drop: "물방울",
};

export type AvatarLook = { key: AvatarKey; color: AvatarColor; shape: AvatarShape; label: string };

/** key → 색·모양·읽을 이름. a01 = 노랑 동그라미, a04 = 보라 동그라미 … */
export function avatarLook(key: AvatarKey): AvatarLook {
  const index = AVATAR_KEYS.indexOf(key);
  const color = AVATAR_COLORS[Math.floor(index / AVATAR_SHAPES.length)] as AvatarColor;
  const shape = AVATAR_SHAPES[index % AVATAR_SHAPES.length] as AvatarShape;
  return { key, color, shape, label: `${COLOR_LABEL[color]} ${SHAPE_LABEL[shape]}` };
}

/** 격자에 그릴 12종 전체 */
export const AVATAR_LOOKS: readonly AvatarLook[] = AVATAR_KEYS.map(avatarLook);

export type SetAvatarResult =
  | { status: "ok"; avatarKey: AvatarKey }
  | { status: "invalid_avatar" | "not_authenticated" | "not_registered" };

const SET_AVATAR_FAIL = new Set<string>(["invalid_avatar", "not_authenticated", "not_registered"]);

export function parseSetAvatar(raw: unknown): SetAvatarResult | null {
  if (!isRecord(raw) || typeof raw.status !== "string") return null;
  if (raw.status === "ok") {
    return isAvatarKey(raw.avatar_key) ? { status: "ok", avatarKey: raw.avatar_key } : null;
  }
  return SET_AVATAR_FAIL.has(raw.status)
    ? { status: raw.status as Exclude<SetAvatarResult["status"], "ok"> }
    : null;
}

export function setAvatarMessage(result: SetAvatarResult): string {
  switch (result.status) {
    case "ok":
      return "아바타를 바꿨어요.";
    case "invalid_avatar":
      return "고를 수 없는 아바타예요. 목록에서 다시 골라 주세요.";
    case "not_registered":
      return "가입을 먼저 마쳐 주세요.";
    case "not_authenticated":
      return "로그인이 풀렸어요. 다시 로그인해 주세요.";
  }
}

// ---- 닉네임 변경 ----

export type ChangeNicknameResult =
  | { status: "ok"; nickname: string; nextChangeAt: string }
  | { status: "cooldown"; nextChangeAt: string }
  | { status: "invalid_nickname" | "nickname_taken" | "same_nickname" | "not_authenticated" | "not_registered" };

const CHANGE_NICKNAME_FAIL = new Set<string>([
  "invalid_nickname",
  "nickname_taken",
  "same_nickname",
  "not_authenticated",
  "not_registered",
]);

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

export function parseChangeNickname(raw: unknown): ChangeNicknameResult | null {
  if (!isRecord(raw) || typeof raw.status !== "string") return null;
  const { next_change_at: nextChangeAt } = raw;
  if (raw.status === "ok") {
    if (typeof raw.nickname !== "string" || raw.nickname.length === 0) return null;
    if (!isTimestamp(nextChangeAt)) return null;
    return { status: "ok", nickname: raw.nickname, nextChangeAt };
  }
  if (raw.status === "cooldown") {
    return isTimestamp(nextChangeAt) ? { status: "cooldown", nextChangeAt } : null;
  }
  return CHANGE_NICKNAME_FAIL.has(raw.status)
    ? { status: raw.status as Exclude<ChangeNicknameResult["status"], "ok" | "cooldown"> }
    : null;
}

/** 닉네임 변경 간격 (서버 ssong_nickname_cooldown() 과 같은 값. 안내 문구·버튼 비활성화 판단에만 쓴다) */
export const NICKNAME_COOLDOWN_DAYS = 7;
const DAY_MS = 86400e3;

/** 다음 변경 가능 날짜 (한국 시간 기준 "12월 9일 (화)"). 시각이 깨졌으면 빈 문자열 */
export function nextChangeLabel(nextChangeAt: string): string {
  const ms = Date.parse(nextChangeAt);
  if (Number.isNaN(ms)) return "";
  return koreanDateLabel(kstDayNumber(new Date(ms)));
}

/** 쿨다운이 남아 있으면 다음 변경 가능 시각, 끝났거나 아직 바꾼 적 없으면 null */
export function cooldownUntil(changedAt: string | null, now: Date): string | null {
  if (changedAt === null) return null;
  const changed = Date.parse(changedAt);
  if (Number.isNaN(changed)) return null;
  const next = changed + NICKNAME_COOLDOWN_DAYS * DAY_MS;
  return next > now.getTime() ? new Date(next).toISOString() : null;
}

/** 쿨다운 중이면 안내 문구, 끝났으면 null (최종 판단은 서버가 한다) */
export function cooldownNotice(changedAt: string | null, now: Date): string | null {
  const next = cooldownUntil(changedAt, now);
  if (next === null) return null;
  return `닉네임은 ${NICKNAME_COOLDOWN_DAYS}일에 한 번 바꿀 수 있어요. ${nextChangeLabel(next)}부터 다시 바꿀 수 있어요.`;
}

export function changeNicknameMessage(result: ChangeNicknameResult): string {
  switch (result.status) {
    case "ok":
      return `닉네임을 ${result.nickname}으로 바꿨어요.`;
    case "cooldown":
      return `닉네임은 ${NICKNAME_COOLDOWN_DAYS}일에 한 번 바꿀 수 있어요. ${nextChangeLabel(result.nextChangeAt)}부터 다시 바꿀 수 있어요.`;
    case "invalid_nickname":
      return `닉네임은 ${NICKNAME_MIN_LENGTH}~${NICKNAME_MAX_LENGTH}자, 한글·영문·숫자·밑줄만 쓸 수 있어요.`;
    case "nickname_taken":
      return "이미 쓰고 있는 닉네임이에요. 다른 닉네임을 적어 주세요.";
    case "same_nickname":
      return "지금 쓰는 닉네임과 같아요.";
    case "not_registered":
      return "가입을 먼저 마쳐 주세요.";
    case "not_authenticated":
      return "로그인이 풀렸어요. 다시 로그인해 주세요.";
  }
}

/** 입력 칸 아래 규칙 안내 (가입 화면과 같은 규칙) */
export const NICKNAME_RULE_NOTICE = `${NICKNAME_MIN_LENGTH}~${NICKNAME_MAX_LENGTH}자, 한글·영문·숫자·밑줄만 쓸 수 있어요. ${NICKNAME_COOLDOWN_DAYS}일에 한 번 바꿀 수 있어요.`;
