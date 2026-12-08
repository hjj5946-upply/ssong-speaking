import { describe, expect, it } from "vitest";
import { parseGlobalRanking, parseRanking } from "@/lib/gamification/gamification";
import {
  BADGE_CATEGORIES,
  BADGE_KEYS,
  BADGE_META,
  badgeKeyOf,
  badgeLook,
  badgeProgressLabel,
  groupBadges,
  newBadgesLine,
  parseMyBadges,
  parseSetFeatured,
  parseSyncBadges,
  setFeaturedMessage,
  type BadgeState,
} from "./badges";

/** 서버 응답 모양의 배지 한 칸 */
const rawBadge = (key: string, over: Record<string, unknown> = {}) => ({
  key,
  earned: false,
  earned_at: null,
  is_new: false,
  current: null,
  target: null,
  ...over,
});

const rawMine = (over: Record<string, unknown> = {}, badges = BADGE_KEYS.map((k) => rawBadge(k))) => ({
  status: "ok",
  total: 28,
  earned_count: badges.filter((b) => (b as { earned: boolean }).earned).length,
  featured: null,
  badges,
  ...over,
});

describe("배지 목록", () => {
  it("28개, 이름이 서로 다르고, 모양·기호·작은 글자 조합도 서로 다르다(색 없이 구분)", () => {
    expect(BADGE_KEYS).toHaveLength(28);
    expect(new Set(BADGE_KEYS.map((k) => BADGE_META[k].name)).size).toBe(28);
    const looks = BADGE_KEYS.map((k) => {
      const l = badgeLook(k);
      return `${l.shape}|${l.glyph}|${l.sub}`;
    });
    expect(new Set(looks).size).toBe(28);
    for (const k of BADGE_KEYS) {
      expect(badgeLook(k).glyph.length).toBeLessThanOrEqual(4);
      expect(BADGE_META[k].condition.length).toBeGreaterThan(0);
    }
  });

  it("아바타 모양(동그라미·네모·물방울)은 쓰지 않는다", () => {
    for (const k of BADGE_KEYS) expect(["round", "square", "drop"]).not.toContain(badgeLook(k).shape);
  });

  it("카테고리별 개수: 출석 5·단어 6·문장 3·말하기 2·문장 만들기 2·철자 2·완벽 2·그 밖 6", () => {
    const counts: Record<string, number> = Object.fromEntries(BADGE_CATEGORIES.map((c) => [c, 0]));
    for (const k of BADGE_KEYS) counts[BADGE_META[k].category] = (counts[BADGE_META[k].category] ?? 0) + 1;
    expect(counts).toEqual({ streak: 5, words: 6, sentences: 3, speaking: 2, build: 2, spelling: 2, perfect: 2, etc: 6 });
  });

  it("badgeKeyOf: 모르는 값·null 은 null", () => {
    expect(badgeKeyOf("friend_1")).toBe("friend_1");
    expect(badgeKeyOf("nope")).toBeNull();
    expect(badgeKeyOf(null)).toBeNull();
    expect(badgeKeyOf(undefined)).toBeNull();
  });
});

describe("내 배지 응답 해석", () => {
  it("정상 응답: 진행도·NEW·대표 배지", () => {
    const badges = BADGE_KEYS.map((k) => rawBadge(k));
    badges[6] = rawBadge("words_50", { current: 37, target: 50 });
    badges[23] = rawBadge("friend_1", { earned: true, earned_at: "2026-12-08T01:00:00+00:00", is_new: true });
    const r = parseMyBadges(rawMine({ featured: "friend_1" }, badges));
    expect(r?.status).toBe("ok");
    if (r?.status !== "ok") return;
    expect(r.data.earnedCount).toBe(1);
    expect(r.data.featured).toBe("friend_1");
    const words = r.data.badges.find((b) => b.key === "words_50") as BadgeState;
    expect(badgeProgressLabel(words)).toBe("37/50");
    const friend = r.data.badges.find((b) => b.key === "friend_1") as BadgeState;
    expect(friend).toMatchObject({ earned: true, isNew: true });
    expect(badgeProgressLabel(friend)).toBeNull();
    expect(groupBadges(r.data.badges).map((g) => g.badges.length)).toEqual([5, 6, 3, 2, 2, 2, 2, 6]);
  });

  it("진행 값이 목표를 넘으면 목표로 자른다", () => {
    expect(
      badgeProgressLabel({ key: "streak_7", earned: false, earnedAt: null, isNew: false, progress: { current: 9, target: 7 } }),
    ).toBe("7/7");
  });

  it("모양이 어긋나면 null: 개수·순서·획득 수·대표 배지(미획득)·시각", () => {
    expect(parseMyBadges(null)).toBeNull();
    expect(parseMyBadges({ status: "weird" })).toBeNull();
    expect(parseMyBadges(rawMine({}, BADGE_KEYS.slice(1).map((k) => rawBadge(k))))).toBeNull();
    expect(parseMyBadges(rawMine({}, [...BADGE_KEYS].reverse().map((k) => rawBadge(k))))).toBeNull();
    expect(parseMyBadges(rawMine({ earned_count: 3 }))).toBeNull();
    expect(parseMyBadges(rawMine({ featured: "friend_1" }))).toBeNull();
    const bad = BADGE_KEYS.map((k) => rawBadge(k));
    bad[0] = rawBadge("streak_3", { earned: true, earned_at: "not a date" });
    expect(parseMyBadges(rawMine({}, bad))).toBeNull();
  });

  it("미가입·미로그인은 상태만", () => {
    expect(parseMyBadges({ status: "not_registered" })).toEqual({ status: "not_registered" });
  });
});

describe("동기화 응답과 결과 화면 안내", () => {
  it("새 배지 목록 해석 (모르는 키는 건너뛴다)", () => {
    expect(parseSyncBadges({ status: "ok", new: [] })).toEqual({ status: "ok", newKeys: [] });
    expect(
      parseSyncBadges({ status: "ok", new: [{ key: "spell_first", earned_at: "x" }, { key: "future_badge" }] }),
    ).toEqual({ status: "ok", newKeys: ["spell_first"] });
    expect(parseSyncBadges({ status: "ok" })).toBeNull();
    expect(parseSyncBadges({ status: "ok", new: [1] })).toBeNull();
    expect(parseSyncBadges({ status: "not_authenticated" })).toEqual({ status: "not_authenticated" });
  });

  it("0개 → null, 1개 → 이름, 3개 → 세 이름, 4개 이상 → 세 이름 + 외 N개", () => {
    expect(newBadgesLine([])).toBeNull();
    expect(newBadgesLine(["spell_first"])).toBe("새 배지: 첫 철자");
    expect(newBadgesLine(["streak_3", "friend_1", "week_300"])).toBe("새 배지: 사흘 연속, 첫 친구, 알찬 한 주");
    expect(newBadgesLine(["streak_3", "streak_7", "friend_1", "friend_5", "week_300"])).toBe(
      "새 배지: 사흘 연속, 일주일 개근, 첫 친구 외 2개",
    );
  });
});

describe("대표 배지 응답", () => {
  it("설정·해제·실패 해석과 문구", () => {
    const set = parseSetFeatured({ status: "ok", featured: "friend_1" });
    expect(set).toEqual({ status: "ok", featured: "friend_1" });
    expect(setFeaturedMessage(set!)).toContain("첫 친구");
    expect(parseSetFeatured({ status: "ok", featured: null })).toEqual({ status: "ok", featured: null });
    expect(parseSetFeatured({ status: "ok", featured: "nope" })).toBeNull();
    expect(parseSetFeatured({ status: "not_earned" })).toEqual({ status: "not_earned" });
    expect(parseSetFeatured({ status: "boom" })).toBeNull();
  });
});

describe("랭킹 응답의 badge_key (추가 키)", () => {
  const entry = { rank: 1, nickname: "a", xp: 10, streak: 0, is_me: true, avatar_key: "a01" };
  it("친구 랭킹: 있으면 키, 없거나(적용 전 서버) 모르는 값이면 null", () => {
    const base = { status: "ok", week_start: "2026-12-07", friend_count: 0, friend_limit: 30 };
    const withKey = parseRanking({ ...base, entries: [{ ...entry, badge_key: "streak_7" }] });
    expect(withKey?.status === "ok" && withKey.ranking.entries[0]?.badgeKey).toBe("streak_7");
    const without = parseRanking({ ...base, entries: [entry] });
    expect(without?.status === "ok" && without.ranking.entries[0]?.badgeKey).toBeNull();
    const unknown = parseRanking({ ...base, entries: [{ ...entry, badge_key: "zzz" }] });
    expect(unknown?.status === "ok" && unknown.ranking.entries[0]?.badgeKey).toBeNull();
  });

  it("전체 랭킹: entries·me 모두", () => {
    const r = parseGlobalRanking({
      status: "ok",
      week_start: "2026-12-07",
      total_ranked: 1,
      entries: [{ rank: 1, nickname: "a", weekly_xp: 10, streak: 0, is_me: false, avatar_key: "a01", badge_key: "friend_5" }],
      me: { rank: null, weekly_xp: 0, streak: 0, nickname: "me", avatar_key: "a02", public: true, badge_key: null },
    });
    expect(r?.status).toBe("ok");
    if (r?.status !== "ok") return;
    expect(r.ranking.entries[0]?.badgeKey).toBe("friend_5");
    expect(r.ranking.me.badgeKey).toBeNull();
  });
});
