// M10-B 업적 배지: 배지 목록·이름·조건 문구·아이콘 모양, 서버 응답 해석, 안내 문구 (순수 함수).
// 획득 판정·진행도·대표 배지 검증은 모두 서버(ssong_sync_badges·ssong_get_my_badges·ssong_set_featured_badge)가 한다.
// 배지 목록은 서버 ssong_badge_keys() 와 같은 순서·같은 값이어야 한다(화면이 28칸 격자를 그려야 해서 목록이 양쪽에 있다).
// 이름·아이콘은 이 서비스의 오리지널이다(다른 학습 앱의 배지 이름·모양·이미지를 따르지 않는다). 보상 XP 는 없다.

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

/** 서버 ssong_badge_keys() 와 같은 28개 (카테고리 순) */
export const BADGE_KEYS = [
  "streak_3",
  "streak_7",
  "streak_14",
  "streak_30",
  "streak_100",
  "word_first_set",
  "words_50",
  "words_200",
  "words_500",
  "box5_10",
  "box5_50",
  "squiz_first",
  "squiz_10",
  "sreview_first",
  "speak_first",
  "speak_20",
  "build_first",
  "build_10",
  "spell_first",
  "spell_10",
  "perfect_1",
  "perfect_10",
  "today_all",
  "friend_1",
  "friend_5",
  "week_300",
  "week_1000",
  "all_rounder",
] as const;
export type BadgeKey = (typeof BADGE_KEYS)[number];

export function isBadgeKey(value: unknown): value is BadgeKey {
  return typeof value === "string" && (BADGE_KEYS as readonly string[]).includes(value);
}

/** 모르는 값·null 이면 null (랭킹 응답의 badge_key 해석용: 배지가 없거나 서버가 아직 안 주면 표시하지 않는다) */
export function badgeKeyOf(value: unknown): BadgeKey | null {
  return isBadgeKey(value) ? value : null;
}

// ---- 카테고리와 아이콘 모양 ----
// 아이콘 = 카테고리별 바깥 모양 + 안쪽 기호(큰 글자) + 작은 글자. 색은 장식일 뿐이고 의미는 모양·기호·이름으로 전달한다.
// 아바타(동그라미·네모·물방울)와 겹치지 않는 모양만 쓴다.

export const BADGE_CATEGORIES = ["streak", "words", "sentences", "speaking", "build", "spelling", "perfect", "etc"] as const;
export type BadgeCategory = (typeof BADGE_CATEGORIES)[number];

export type BadgeShape = "hexagon" | "shield" | "diamond" | "octagon" | "pentagon" | "bookmark" | "burst" | "scallop";
/** 디자인 토큰 색(아바타와 같은 4색). 장식용 */
export type BadgeTone = "lemon" | "violet" | "tangerine" | "rose";

export const BADGE_CATEGORY_META: Record<BadgeCategory, { label: string; shape: BadgeShape; tone: BadgeTone }> = {
  streak: { label: "출석", shape: "hexagon", tone: "tangerine" },
  words: { label: "단어", shape: "shield", tone: "lemon" },
  sentences: { label: "문장", shape: "diamond", tone: "violet" },
  speaking: { label: "말하기", shape: "octagon", tone: "rose" },
  build: { label: "문장 만들기", shape: "pentagon", tone: "violet" },
  spelling: { label: "철자 쓰기", shape: "bookmark", tone: "lemon" },
  perfect: { label: "완벽한 세트", shape: "burst", tone: "tangerine" },
  etc: { label: "그 밖", shape: "scallop", tone: "rose" },
};

export type BadgeMeta = {
  category: BadgeCategory;
  /** 배지 이름 (한국어, 오리지널) */
  name: string;
  /** 얻는 조건 (잠긴 배지에 보여 준다) */
  condition: string;
  /** 아이콘 안쪽 큰 기호 (숫자 등, 4글자 이하) */
  glyph: string;
  /** 아이콘 안쪽 작은 글자 (2글자 이하) */
  sub: string;
};

export const BADGE_META: Record<BadgeKey, BadgeMeta> = {
  streak_3: { category: "streak", name: "사흘 연속", condition: "3일 연속 출석하기", glyph: "3", sub: "일" },
  streak_7: { category: "streak", name: "일주일 개근", condition: "7일 연속 출석하기", glyph: "7", sub: "일" },
  streak_14: { category: "streak", name: "2주 개근", condition: "14일 연속 출석하기", glyph: "14", sub: "일" },
  streak_30: { category: "streak", name: "한 달 개근", condition: "30일 연속 출석하기", glyph: "30", sub: "일" },
  streak_100: { category: "streak", name: "백일 개근", condition: "100일 연속 출석하기", glyph: "100", sub: "일" },
  word_first_set: {
    category: "words",
    name: "첫 단어 세트",
    condition: "새 단어 학습 세트를 처음 마치기",
    glyph: "1",
    sub: "세트",
  },
  words_50: { category: "words", name: "단어 주머니", condition: "단어 50개 학습하기", glyph: "50", sub: "단어" },
  words_200: { category: "words", name: "단어 바구니", condition: "단어 200개 학습하기", glyph: "200", sub: "단어" },
  words_500: { category: "words", name: "단어 곳간", condition: "단어 500개 학습하기", glyph: "500", sub: "단어" },
  box5_10: {
    category: "words",
    name: "단단한 기억",
    condition: "복습 마지막 칸(30일 간격)에 단어 10개 올리기",
    glyph: "10",
    sub: "기억",
  },
  box5_50: {
    category: "words",
    name: "흔들림 없는 기억",
    condition: "복습 마지막 칸(30일 간격)에 단어 50개 올리기",
    glyph: "50",
    sub: "기억",
  },
  squiz_first: {
    category: "sentences",
    name: "첫 문장 퀴즈",
    condition: "문장 퀴즈 세트를 처음 끝까지 풀기",
    glyph: "1",
    sub: "퀴즈",
  },
  squiz_10: { category: "sentences", name: "문장 탐험가", condition: "문장 퀴즈 10세트 끝까지 풀기", glyph: "10", sub: "퀴즈" },
  sreview_first: {
    category: "sentences",
    name: "문장 되짚기",
    condition: "문장 복습 세트를 처음 끝까지 풀기",
    glyph: "1",
    sub: "복습",
  },
  speak_first: { category: "speaking", name: "첫 목소리", condition: "말하기 연습에서 문장 1개 통과하기", glyph: "1", sub: "통과" },
  speak_20: { category: "speaking", name: "또박또박", condition: "말하기 연습에서 문장 20개 통과하기", glyph: "20", sub: "통과" },
  build_first: {
    category: "build",
    name: "첫 문장 조립",
    condition: "문장 만들기 세트를 처음 끝까지 풀기",
    glyph: "1",
    sub: "세트",
  },
  build_10: { category: "build", name: "문장 건축가", condition: "문장 만들기 10세트 끝까지 풀기", glyph: "10", sub: "세트" },
  spell_first: {
    category: "spelling",
    name: "첫 철자",
    condition: "철자 쓰기 세트를 처음 끝까지 풀기",
    glyph: "1",
    sub: "세트",
  },
  spell_10: { category: "spelling", name: "철자 장인", condition: "철자 쓰기 10세트 끝까지 풀기", glyph: "10", sub: "세트" },
  perfect_1: {
    category: "perfect",
    name: "전부 정답",
    condition: "단어 학습·문장 퀴즈·문장 만들기·철자 쓰기 중 한 세트를 모두 맞히기",
    glyph: "1",
    sub: "만점",
  },
  perfect_10: {
    category: "perfect",
    name: "만점 수집가",
    condition: "모두 맞힌 세트 10번 (단어 학습·문장 퀴즈·문장 만들기·철자 쓰기 합산)",
    glyph: "10",
    sub: "만점",
  },
  today_all: {
    category: "etc",
    name: "하루 완주",
    condition: "홈의 오늘의 학습 4가지를 하루에 모두 끝내기",
    glyph: "4/4",
    sub: "오늘",
  },
  friend_1: { category: "etc", name: "첫 친구", condition: "친구 1명 추가하기", glyph: "1", sub: "친구" },
  friend_5: { category: "etc", name: "다섯 친구", condition: "친구 5명 모으기", glyph: "5", sub: "친구" },
  week_300: { category: "etc", name: "알찬 한 주", condition: "한 주(월~일)에 300 XP 모으기", glyph: "300", sub: "XP" },
  week_1000: { category: "etc", name: "꽉 찬 한 주", condition: "한 주(월~일)에 1000 XP 모으기", glyph: "1000", sub: "XP" },
  all_rounder: {
    category: "etc",
    name: "골고루 학습",
    condition: "단어 학습·문장 퀴즈·말하기·문장 만들기·철자 쓰기를 각각 한 세트 이상 끝내기",
    glyph: "5",
    sub: "골고루",
  },
};

export function badgeName(key: BadgeKey): string {
  return BADGE_META[key].name;
}

/** 아이콘 모양과 색 (카테고리에서 온다) */
export function badgeLook(key: BadgeKey): { shape: BadgeShape; tone: BadgeTone; glyph: string; sub: string } {
  const meta = BADGE_META[key];
  const category = BADGE_CATEGORY_META[meta.category];
  return { shape: category.shape, tone: category.tone, glyph: meta.glyph, sub: meta.sub };
}

// ---- 내 배지 (ssong_get_my_badges) ----

export type BadgeState = {
  key: BadgeKey;
  earned: boolean;
  /** 획득 시각 (미획득이면 null) */
  earnedAt: string | null;
  /** 내 정보에서 아직 확인하지 않은 새 배지 */
  isNew: boolean;
  /** 개수 기준 배지의 진행도 (목표가 2 이상인 배지만, 나머지는 null) */
  progress: { current: number; target: number } | null;
};

export type MyBadges = {
  badges: BadgeState[];
  featured: BadgeKey | null;
  earnedCount: number;
  total: number;
};

export type MyBadgesResult = { status: "ok"; data: MyBadges } | { status: "not_authenticated" | "not_registered" };

function parseBadgeState(raw: unknown, key: BadgeKey): BadgeState | null {
  if (!isRecord(raw) || raw.key !== key) return null;
  const { earned, earned_at: earnedAt, is_new: isNew, current, target } = raw;
  if (typeof earned !== "boolean" || typeof isNew !== "boolean") return null;
  if (earned ? !isTimestamp(earnedAt) : earnedAt !== null) return null;
  let progress: BadgeState["progress"] = null;
  if (current !== null || target !== null) {
    if (!isCount(current) || !isCount(target) || target < 1) return null;
    progress = { current, target };
  }
  return { key, earned, earnedAt: earned ? (earnedAt as string) : null, isNew: earned && isNew, progress };
}

/** 서버 응답 해석. 모양이 다르면 null (화면은 배지 카드를 "불러오지 못했어요" 로 바꾼다) */
export function parseMyBadges(raw: unknown): MyBadgesResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "not_authenticated" || status === "not_registered") return { status };
  if (status !== "ok") return null;
  const { total, earned_count: earnedCount, featured } = raw;
  if (!isCount(total) || !isCount(earnedCount)) return null;
  if (!Array.isArray(raw.badges) || raw.badges.length !== BADGE_KEYS.length || total !== BADGE_KEYS.length) return null;
  const badges: BadgeState[] = [];
  for (const [i, key] of BADGE_KEYS.entries()) {
    const state = parseBadgeState(raw.badges[i], key);
    if (!state) return null;
    badges.push(state);
  }
  if (earnedCount !== badges.filter((b) => b.earned).length) return null;
  if (featured !== null && !isBadgeKey(featured)) return null;
  // 대표 배지는 획득한 배지여야 한다(서버 제약과 같은 조건)
  const featuredKey = featured === null ? null : featured;
  if (featuredKey !== null && !badges.some((b) => b.key === featuredKey && b.earned)) return null;
  return { status: "ok", data: { badges, featured: featuredKey, earnedCount, total } };
}

/** 카테고리별로 묶은 목록 (화면 격자 순서) */
export function groupBadges(badges: BadgeState[]): { category: BadgeCategory; label: string; badges: BadgeState[] }[] {
  return BADGE_CATEGORIES.map((category) => ({
    category,
    label: BADGE_CATEGORY_META[category].label,
    badges: badges.filter((b) => BADGE_META[b.key].category === category),
  }));
}

/** 잠긴 배지의 진행 표시 "37/50" (진행도가 없거나 이미 얻었으면 null). 넘친 값은 목표로 자른다 */
export function badgeProgressLabel(state: BadgeState): string | null {
  if (state.earned || !state.progress) return null;
  const { current, target } = state.progress;
  return `${Math.min(current, target)}/${target}`;
}

// ---- 동기화 (ssong_sync_badges) ----

export type SyncBadgesResult = { status: "ok"; newKeys: BadgeKey[] } | { status: "not_authenticated" | "not_registered" };

/** 모양이 다르면 null. 모르는 키(서버가 더 새 버전)는 건너뛴다 */
export function parseSyncBadges(raw: unknown): SyncBadgesResult | null {
  if (!isRecord(raw)) return null;
  const { status } = raw;
  if (status === "not_authenticated" || status === "not_registered") return { status };
  if (status !== "ok" || !Array.isArray(raw.new)) return null;
  const newKeys: BadgeKey[] = [];
  for (const item of raw.new) {
    if (!isRecord(item) || typeof item.key !== "string") return null;
    if (isBadgeKey(item.key) && !newKeys.includes(item.key)) newKeys.push(item.key);
  }
  return { status: "ok", newKeys };
}

/** 결과 화면 안내 한 줄에 이름을 보여 줄 최대 개수 */
export const NEW_BADGES_SHOWN = 3;

/** "새 배지: 첫 철자, 전부 정답" / 4개 이상이면 "새 배지: A, B, C 외 2개". 없으면 null */
export function newBadgesLine(keys: readonly BadgeKey[]): string | null {
  if (keys.length === 0) return null;
  const names = keys.slice(0, NEW_BADGES_SHOWN).map(badgeName).join(", ");
  const rest = keys.length - NEW_BADGES_SHOWN;
  return rest > 0 ? `새 배지: ${names} 외 ${rest}개` : `새 배지: ${names}`;
}

// ---- 대표 배지 (ssong_set_featured_badge) ----

export type SetFeaturedResult =
  | { status: "ok"; featured: BadgeKey | null }
  | { status: "invalid_badge" | "not_earned" | "not_authenticated" | "not_registered" };

const SET_FEATURED_FAIL = new Set<string>(["invalid_badge", "not_earned", "not_authenticated", "not_registered"]);

export function parseSetFeatured(raw: unknown): SetFeaturedResult | null {
  if (!isRecord(raw) || typeof raw.status !== "string") return null;
  if (raw.status === "ok") {
    if (raw.featured === null) return { status: "ok", featured: null };
    return isBadgeKey(raw.featured) ? { status: "ok", featured: raw.featured } : null;
  }
  return SET_FEATURED_FAIL.has(raw.status)
    ? { status: raw.status as Exclude<SetFeaturedResult["status"], "ok"> }
    : null;
}

export function setFeaturedMessage(result: SetFeaturedResult): string {
  switch (result.status) {
    case "ok":
      return result.featured === null
        ? "대표 배지를 해제했어요."
        : `${badgeName(result.featured)} 배지를 대표로 정했어요. 랭킹에서 닉네임 옆에 보여요.`;
    case "not_earned":
      return "아직 얻지 않은 배지는 대표로 정할 수 없어요.";
    case "invalid_badge":
      return "고를 수 없는 배지예요.";
    case "not_registered":
      return "가입을 먼저 마쳐 주세요.";
    case "not_authenticated":
      return "로그인이 풀렸어요. 다시 로그인해 주세요.";
  }
}

/** 랭킹 아이콘의 읽을 이름 */
export function featuredBadgeLabel(key: BadgeKey): string {
  return `대표 배지: ${badgeName(key)}`;
}
