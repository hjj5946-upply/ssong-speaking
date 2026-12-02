// M3 게임화: XP·연속 출석·주간 친구 랭킹 응답 해석과 표시 문구 (순수 함수).
// XP 계산, 연속 출석, 랭킹 집계는 모두 서버(SQL)가 한다. 여기서는 응답 모양 확인과 문구만 만든다.
import { dayNumberOf, koreanDateLabel } from "@/lib/learn/day";
import { avatarKeyOf, type AvatarKey } from "@/lib/profile/profile";

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

// ---- 세트 결과 XP ----

/** 이번 세트로 얻은 XP (서버 기록 기준) */
export type EarnedXp = { correct: number; bonus: number; total: number };

/** 제출 응답의 xp_correct·xp_bonus·xp_total. 없거나(M3 적용 전 서버) 형식이 다르면 null → 화면은 XP 줄을 숨긴다 */
export function parseEarnedXp(raw: Raw): EarnedXp | null {
  const { xp_correct: correct, xp_bonus: bonus, xp_total: total } = raw;
  if (!isCount(correct) || !isCount(bonus) || !isCount(total) || correct + bonus !== total) return null;
  return { correct, bonus, total };
}

// ---- 홈: XP·연속 출석 ----

export type Effort = {
  todayXp: number;
  weekXp: number;
  /** 연속 출석 일수 (오늘 아직 안 했어도 어제까지 이어졌으면 그 일수) */
  streak: number;
  attendedToday: boolean;
};

/** 대시보드 응답의 today_xp·week_xp·streak·attended_today. 없으면(M3 적용 전 서버) null */
export function parseEffort(raw: Raw): Effort | null {
  const { today_xp: todayXp, week_xp: weekXp, streak, attended_today: attendedToday } = raw;
  if (!isCount(todayXp) || !isCount(weekXp) || !isCount(streak) || typeof attendedToday !== "boolean") return null;
  return { todayXp, weekXp, streak, attendedToday };
}

/** 연속 출석 안내 문구 (색 없이 글자로도 상태를 전달한다) */
export function streakMessage(effort: Pick<Effort, "streak" | "attendedToday">): string {
  if (effort.attendedToday) return `오늘 출석 완료! ${effort.streak}일째 이어지고 있어요.`;
  if (effort.streak > 0) return `오늘 한 세트만 하면 ${effort.streak + 1}일째로 이어져요.`;
  return "오늘 한 세트를 하면 연속 출석이 시작돼요.";
}

// ---- 랭킹 ----

export type RankingEntry = {
  rank: number;
  nickname: string;
  xp: number;
  streak: number;
  isMe: boolean;
  /** 아바타. M5-B 적용 전 서버는 안 주므로 기본 아바타로 읽는다 */
  avatarKey: AvatarKey;
};

export type WeeklyRanking = {
  /** 이번 주 월요일 (KST) "YYYY-MM-DD" */
  weekStart: string;
  friendCount: number;
  /** 친구 인원 상한. M5 적용 전 서버는 이 값을 안 주므로 null → 화면은 상한 안내를 숨긴다 */
  friendLimit: number | null;
  entries: RankingEntry[];
};

export type RankingResult = { status: "ok"; ranking: WeeklyRanking } | { status: "not_authenticated" | "not_registered" };

function parseEntry(raw: unknown): RankingEntry | null {
  if (!isRecord(raw)) return null;
  const { rank, nickname, xp, streak, is_me: isMe } = raw;
  if (!isCount(rank) || rank < 1 || typeof nickname !== "string" || nickname.length === 0) return null;
  if (!isCount(xp) || !isCount(streak) || typeof isMe !== "boolean") return null;
  return { rank, nickname, xp, streak, isMe, avatarKey: avatarKeyOf(raw.avatar_key) };
}

export function parseRanking(raw: unknown): RankingResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "not_authenticated" || status === "not_registered") return { status };
  if (status !== "ok") return null;
  const { week_start: weekStart, friend_count: friendCount, friend_limit: friendLimit } = raw;
  if (typeof weekStart !== "string" || dayNumberOf(weekStart) === null || !isCount(friendCount)) return null;
  if (friendLimit !== undefined && (!isCount(friendLimit) || friendLimit < 1)) return null;
  if (!Array.isArray(raw.entries)) return null;
  const entries = raw.entries.map(parseEntry);
  if (!entries.every((e): e is RankingEntry => e !== null)) return null;
  if (entries.filter((e) => e.isMe).length !== 1) return null;
  return {
    status: "ok",
    ranking: { weekStart, friendCount, friendLimit: isCount(friendLimit) ? friendLimit : null, entries },
  };
}

/** "11월 30일 (월) ~ 12월 6일 (일)" */
export function weekRangeLabel(weekStart: string): string {
  const start = dayNumberOf(weekStart);
  if (start === null) return "";
  return `${koreanDateLabel(start)} ~ ${koreanDateLabel(start + 6)}`;
}

// ---- 친구 코드 ----

/** 서버와 같은 글자 집합: 0/O/1/I/L 제외한 대문자·숫자 */
export const FRIEND_CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;

/** 입력 정리(서버와 같은 규칙): 앞뒤 공백 제거 → 대문자 → 하이픈·공백 제거 */
export function normalizeFriendCode(input: string): string {
  return input.trim().toUpperCase().replace(/[\s-]/g, "");
}

export type FriendCodeResult = { status: "ok"; code: string } | { status: "not_authenticated" | "not_registered" };

export function parseFriendCode(raw: unknown): FriendCodeResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "not_authenticated" || status === "not_registered") return { status };
  if (status === "ok" && typeof raw.code === "string" && FRIEND_CODE_PATTERN.test(raw.code)) {
    return { status, code: raw.code };
  }
  return null;
}

export type AddFriendStatus =
  | "ok"
  | "invalid_code"
  | "self"
  | "already_friends"
  | "friend_limit"
  | "not_authenticated"
  | "not_registered"
  | "too_many_attempts";

/** friend_limit: whose 가 'me' 면 내 목록이, 'friend' 면 상대 목록이 가득 찼다 */
export type AddFriendResult =
  | { status: "ok"; nickname: string }
  | { status: "friend_limit"; limit: number; whose: "me" | "friend" }
  | { status: Exclude<AddFriendStatus, "ok" | "friend_limit"> };

const ADD_FRIEND_FAIL = new Set<string>([
  "invalid_code",
  "self",
  "already_friends",
  "not_authenticated",
  "not_registered",
  "too_many_attempts",
]);

export function parseAddFriend(raw: unknown): AddFriendResult | null {
  if (!isRecord(raw) || typeof raw.status !== "string") return null;
  if (raw.status === "ok") {
    return typeof raw.nickname === "string" && raw.nickname.length > 0 ? { status: "ok", nickname: raw.nickname } : null;
  }
  if (raw.status === "friend_limit") {
    const { limit, whose } = raw;
    if (!isCount(limit) || limit < 1 || (whose !== "me" && whose !== "friend")) return null;
    return { status: "friend_limit", limit, whose };
  }
  return ADD_FRIEND_FAIL.has(raw.status)
    ? { status: raw.status as Exclude<AddFriendStatus, "ok" | "friend_limit"> }
    : null;
}

/** 친구 추가 결과 안내 문구 */
export function addFriendMessage(result: AddFriendResult): string {
  switch (result.status) {
    case "ok":
      return `${result.nickname}님과 친구가 됐어요!`;
    case "invalid_code":
      return "없는 코드예요. 8자리 코드를 다시 확인해 주세요.";
    case "self":
      return "내 코드예요. 친구의 코드를 입력해 주세요.";
    case "already_friends":
      return "이미 친구예요.";
    case "friend_limit":
      return result.whose === "me"
        ? `친구는 ${result.limit}명까지 추가할 수 있어요. 목록에서 한 명을 삭제한 뒤 다시 시도해 주세요.`
        : `상대의 친구가 ${result.limit}명으로 가득 찼어요.`;
    case "too_many_attempts":
      return "잘못된 코드를 여러 번 입력했어요. 1시간 뒤에 다시 시도해 주세요.";
    case "not_registered":
      return "가입을 먼저 마쳐 주세요.";
    case "not_authenticated":
      return "로그인이 풀렸어요. 다시 로그인해 주세요.";
  }
}

// ---- 친구 삭제 ----

export type RemoveFriendResult =
  | { status: "ok"; nickname: string }
  | { status: "not_found" | "not_authenticated" | "not_registered" };

const REMOVE_FRIEND_FAIL = new Set<string>(["not_found", "not_authenticated", "not_registered"]);

export function parseRemoveFriend(raw: unknown): RemoveFriendResult | null {
  if (!isRecord(raw) || typeof raw.status !== "string") return null;
  if (raw.status === "ok") {
    return typeof raw.nickname === "string" && raw.nickname.length > 0 ? { status: "ok", nickname: raw.nickname } : null;
  }
  return REMOVE_FRIEND_FAIL.has(raw.status)
    ? { status: raw.status as Exclude<RemoveFriendResult["status"], "ok"> }
    : null;
}

/** 친구 삭제 결과 안내 문구 */
export function removeFriendMessage(result: RemoveFriendResult): string {
  switch (result.status) {
    case "ok":
      return `${result.nickname}님을 삭제했어요.`;
    case "not_found":
      return "이미 친구가 아니에요. 목록을 다시 불러와 주세요.";
    case "not_registered":
      return "가입을 먼저 마쳐 주세요.";
    case "not_authenticated":
      return "로그인이 풀렸어요. 다시 로그인해 주세요.";
  }
}

/** 삭제 확인 팝업 문구 (서로의 목록에서 함께 사라진다는 점을 분명히 알린다) */
export const REMOVE_FRIEND_CONFIRM = "친구를 삭제하면 서로의 목록에서 사라져요";

/** 친구 수가 상한에 닿았을 때의 안내. 아직 여유가 있거나 상한을 모르면 null */
export function friendLimitNotice(ranking: Pick<WeeklyRanking, "friendCount" | "friendLimit">): string | null {
  const { friendCount, friendLimit } = ranking;
  if (friendLimit === null || friendCount < friendLimit) return null;
  return `친구는 ${friendLimit}명까지 추가할 수 있어요. 더 추가하려면 목록에서 한 명을 삭제해 주세요.`;
}
