// M3 게임화: XP·연속 출석·주간 친구 랭킹 응답 해석과 표시 문구 (순수 함수).
// XP 계산, 연속 출석, 랭킹 집계는 모두 서버(SQL)가 한다. 여기서는 응답 모양 확인과 문구만 만든다.
import { dayNumberOf, koreanDateLabel } from "@/lib/learn/day";
import { avatarKeyOf, type AvatarKey } from "@/lib/profile/profile";
import { badgeKeyOf, type BadgeKey } from "@/lib/badges/badges";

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
  /** 대표 배지 (M10-B). 없거나 적용 전 서버·모르는 키면 null → 표시하지 않는다 */
  badgeKey: BadgeKey | null;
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
  return { rank, nickname, xp, streak, isMe, avatarKey: avatarKeyOf(raw.avatar_key), badgeKey: badgeKeyOf(raw.badge_key) };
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

// ---- 전체 랭킹 (M7-A) ----
// 공개 사용자 중 이번 주 XP 상위 N 명 + 내 순위. 집계·순위·공개 필터는 모두 서버(ssong_get_global_ranking)가 한다.
// 응답에는 닉네임·아바타·주간 XP·연속 출석·순위만 들어온다(user_id 없음).

export type GlobalRankingEntry = {
  rank: number;
  nickname: string;
  avatarKey: AvatarKey;
  weeklyXp: number;
  streak: number;
  isMe: boolean;
  /** 대표 배지 (M10-B, 없으면 null) */
  badgeKey: BadgeKey | null;
};

/** 내 순위. rank 가 null 이면 이번 주 XP 가 없어 순위가 없다 */
export type GlobalRankingMe = {
  rank: number | null;
  weeklyXp: number;
  streak: number;
  /** 서버가 주는 내 닉네임. 형식이 어긋나면 null (화면은 내 프로필 닉네임으로 대신한다) */
  nickname: string | null;
  avatarKey: AvatarKey;
  /** 전체 랭킹에 내 닉네임을 공개하는지 */
  isPublic: boolean;
  /** 내 대표 배지 (M10-B, 없으면 null) */
  badgeKey: BadgeKey | null;
};

export type GlobalRanking = {
  /** 이번 주 월요일 (KST) "YYYY-MM-DD" */
  weekStart: string;
  /** 순위가 매겨진 전체 인원(공개 + 이번 주 XP 있음). 목록은 그 중 상위 일부다 */
  totalRanked: number;
  entries: GlobalRankingEntry[];
  me: GlobalRankingMe;
};

export type GlobalRankingResult =
  | { status: "ok"; ranking: GlobalRanking }
  | { status: "not_authenticated" | "not_registered" };

function parseGlobalEntry(raw: unknown): GlobalRankingEntry | null {
  if (!isRecord(raw)) return null;
  const { rank, nickname, weekly_xp: weeklyXp, streak, is_me: isMe } = raw;
  if (!isCount(rank) || rank < 1 || typeof nickname !== "string" || nickname.length === 0) return null;
  if (!isCount(weeklyXp) || !isCount(streak) || typeof isMe !== "boolean") return null;
  return {
    rank,
    nickname,
    weeklyXp,
    streak,
    isMe,
    avatarKey: avatarKeyOf(raw.avatar_key),
    badgeKey: badgeKeyOf(raw.badge_key),
  };
}

function parseGlobalMe(raw: unknown): GlobalRankingMe | null {
  if (!isRecord(raw)) return null;
  const { rank, weekly_xp: weeklyXp, streak, nickname, public: isPublic } = raw;
  if (rank !== null && (!isCount(rank) || rank < 1)) return null;
  if (!isCount(weeklyXp) || !isCount(streak) || typeof isPublic !== "boolean") return null;
  return {
    rank: isCount(rank) ? rank : null,
    weeklyXp,
    streak,
    nickname: typeof nickname === "string" && nickname.length > 0 ? nickname : null,
    avatarKey: avatarKeyOf(raw.avatar_key),
    isPublic,
    badgeKey: badgeKeyOf(raw.badge_key),
  };
}

export function parseGlobalRanking(raw: unknown): GlobalRankingResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "not_authenticated" || status === "not_registered") return { status };
  if (status !== "ok") return null;
  const { week_start: weekStart, total_ranked: totalRanked } = raw;
  if (typeof weekStart !== "string" || dayNumberOf(weekStart) === null || !isCount(totalRanked)) return null;
  if (!Array.isArray(raw.entries)) return null;
  const entries = raw.entries.map(parseGlobalEntry);
  if (!entries.every((e): e is GlobalRankingEntry => e !== null)) return null;
  if (entries.filter((e) => e.isMe).length > 1) return null;
  const me = parseGlobalMe(raw.me);
  if (me === null) return null;
  return { status: "ok", ranking: { weekStart, totalRanked, entries, me } };
}

/** 전체 랭킹 화면이 그릴 내용. 목록 밖의 내 줄·빈 상태 판단을 한곳에 모은다 */
export type GlobalRankingView = {
  entries: GlobalRankingEntry[];
  /** 목록(상위 N)에 내가 없을 때 아래에 따로 보여 줄 내 줄. 목록 안에 있거나 순위가 없으면 null */
  myRow: {
    rank: number;
    weeklyXp: number;
    streak: number;
    nickname: string;
    avatarKey: AvatarKey;
    badgeKey: BadgeKey | null;
  } | null;
  /** 이번 주 XP 가 없어 순위가 없다 */
  noXp: boolean;
  /** 내가 비공개라 다른 사람의 목록에는 내 닉네임이 안 보인다 */
  hidden: boolean;
  /** 아직 순위에 오른 사람이 아무도 없다 */
  empty: boolean;
};

/** 내 닉네임은 서버 응답을 먼저 쓰고, 없으면 화면이 아는 내 닉네임(fallback)을 쓴다 */
export function globalRankingView(ranking: GlobalRanking, fallbackNickname: string): GlobalRankingView {
  const { entries, me } = ranking;
  const inList = entries.some((entry) => entry.isMe);
  return {
    entries,
    myRow:
      me.rank === null || inList
        ? null
        : {
            rank: me.rank,
            weeklyXp: me.weeklyXp,
            streak: me.streak,
            nickname: me.nickname ?? fallbackNickname,
            avatarKey: me.avatarKey,
            badgeKey: me.badgeKey,
          },
    noXp: me.rank === null,
    hidden: !me.isPublic,
    empty: entries.length === 0,
  };
}

export type RankingPublicResult =
  | { status: "ok"; isPublic: boolean }
  | { status: "not_authenticated" | "not_registered" | "invalid_value" };

const RANKING_PUBLIC_FAIL = new Set<string>(["not_authenticated", "not_registered", "invalid_value"]);

export function parseRankingPublic(raw: unknown): RankingPublicResult | null {
  if (!isRecord(raw) || typeof raw.status !== "string") return null;
  if (raw.status === "ok") {
    return typeof raw.public === "boolean" ? { status: "ok", isPublic: raw.public } : null;
  }
  return RANKING_PUBLIC_FAIL.has(raw.status)
    ? { status: raw.status as Exclude<RankingPublicResult["status"], "ok"> }
    : null;
}

/** 전체 랭킹 공개 스위치 설명. 친구 랭킹에는 계속 보인다는 점을 분명히 알린다 */
export const RANKING_PUBLIC_NOTICE =
  "끄면 다른 사람의 전체 랭킹에 내 닉네임과 아바타가 보이지 않아요. 친구 랭킹에는 계속 보여요.";

/** 전체 랭킹에서 내가 숨겨져 있을 때의 안내 */
export const RANKING_HIDDEN_NOTICE = "전체 랭킹에서 내 닉네임이 숨겨져 있어요.";

/** "전체 00명 중" 같은 꼬리말 */
export function globalRankingFootnote(ranking: Pick<GlobalRanking, "entries" | "totalRanked">): string {
  const { entries, totalRanked } = ranking;
  if (totalRanked === 0) return "이번 주에는 아직 순위에 오른 사람이 없어요.";
  if (entries.length >= totalRanked) return `이번 주 순위에 오른 ${totalRanked}명을 모두 보여 줘요.`;
  return `이번 주 순위에 오른 ${totalRanked}명 중 상위 ${entries.length}명이에요.`;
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
