// M7-A 전체 랭킹: 서버 응답 해석과 화면이 그릴 내용(내 줄 위치·50위 밖·빈 상태) 단위 테스트.
// 집계·순위·공개 필터는 서버가 하므로 여기서는 응답 모양과 표시 판단만 본다.
import { describe, expect, it } from "vitest";
import {
  globalRankingFootnote,
  globalRankingView,
  parseGlobalRanking,
  parseRankingPublic,
  type GlobalRanking,
} from "./gamification";

const entry = (rank: number, nickname: string, isMe = false) => ({
  rank,
  nickname,
  avatar_key: "a03",
  weekly_xp: 500 - rank,
  streak: 3,
  is_me: isMe,
});

const raw = (over: Record<string, unknown> = {}) => ({
  status: "ok",
  week_start: "2026-11-30",
  total_ranked: 64,
  entries: [entry(1, "쏭"), entry(2, "나", true), entry(3, "친구")],
  me: { rank: 2, weekly_xp: 498, streak: 3, nickname: "나", avatar_key: "a03", public: true },
  ...over,
});

const parsed = (over: Record<string, unknown> = {}): GlobalRanking => {
  const result = parseGlobalRanking(raw(over));
  if (!result || result.status !== "ok") throw new Error("해석 실패");
  return result.ranking;
};

describe("전체 랭킹 응답 해석", () => {
  it("순위·닉네임·아바타·주간 XP·연속 출석을 읽는다", () => {
    const ranking = parsed();
    expect(ranking.weekStart).toBe("2026-11-30");
    expect(ranking.totalRanked).toBe(64);
    expect(ranking.entries).toHaveLength(3);
    expect(ranking.entries[0]).toEqual({
      rank: 1,
      nickname: "쏭",
      avatarKey: "a03",
      weeklyXp: 499,
      streak: 3,
      isMe: false,
      badgeKey: null, // M10-B 적용 전 서버는 badge_key 를 안 준다
    });
    expect(ranking.me).toEqual({
      rank: 2,
      weeklyXp: 498,
      streak: 3,
      nickname: "나",
      avatarKey: "a03",
      isPublic: true,
      badgeKey: null,
    });
  });

  it("순위가 없을 때(이번 주 XP 0)는 rank 가 null", () => {
    const ranking = parsed({
      entries: [],
      me: { rank: null, weekly_xp: 0, streak: 0, nickname: "나", avatar_key: "a01", public: true },
    });
    expect(ranking.me.rank).toBeNull();
    expect(ranking.me.weeklyXp).toBe(0);
  });

  it("모르는 아바타는 기본 아바타로 읽는다 (화면이 깨지지 않게)", () => {
    const ranking = parsed({ entries: [{ ...entry(1, "쏭"), avatar_key: "zz" }] });
    expect(ranking.entries[0]?.avatarKey).toBe("a01");
  });

  it("거절 응답은 그대로 전달한다", () => {
    expect(parseGlobalRanking({ status: "not_authenticated" })).toEqual({ status: "not_authenticated" });
    expect(parseGlobalRanking({ status: "not_registered" })).toEqual({ status: "not_registered" });
  });

  it("모양이 어긋난 응답은 null (화면은 오류 안내를 띄운다)", () => {
    expect(parseGlobalRanking(null)).toBeNull();
    expect(parseGlobalRanking({ status: "weird" })).toBeNull();
    expect(parseGlobalRanking(raw({ week_start: "어제" }))).toBeNull();
    expect(parseGlobalRanking(raw({ total_ranked: -1 }))).toBeNull();
    expect(parseGlobalRanking(raw({ entries: "x" }))).toBeNull();
    expect(parseGlobalRanking(raw({ me: undefined }))).toBeNull();
    expect(parseGlobalRanking(raw({ me: { rank: 2, weekly_xp: 1, streak: 0, public: "yes" } }))).toBeNull();
    expect(parseGlobalRanking(raw({ me: { rank: 0, weekly_xp: 1, streak: 0, public: true } }))).toBeNull();
    // 내 줄이 두 개일 수는 없다
    expect(parseGlobalRanking(raw({ entries: [entry(1, "나", true), entry(2, "쏭", true)] }))).toBeNull();
    // 순위는 1 이상
    expect(parseGlobalRanking(raw({ entries: [entry(0, "쏭")] }))).toBeNull();
  });
});

describe("화면이 그릴 내용", () => {
  it("목록 안에 내가 있으면 아래에 내 줄을 또 보여 주지 않는다", () => {
    const view = globalRankingView(parsed(), "나");
    expect(view.myRow).toBeNull();
    expect(view.noXp).toBe(false);
    expect(view.hidden).toBe(false);
    expect(view.empty).toBe(false);
  });

  it("50위 밖이면 목록 아래에 내 줄을 따로 보여 준다", () => {
    const view = globalRankingView(
      parsed({
        entries: [entry(1, "쏭"), entry(2, "친구")],
        me: { rank: 64, weekly_xp: 7, streak: 1, nickname: "나", avatar_key: "a05", public: true },
      }),
      "나",
    );
    expect(view.myRow).toEqual({ rank: 64, weeklyXp: 7, streak: 1, nickname: "나", avatarKey: "a05", badgeKey: null });
    expect(view.noXp).toBe(false);
  });

  it("서버가 내 닉네임을 안 주면 화면이 아는 닉네임을 쓴다", () => {
    const view = globalRankingView(
      parsed({
        entries: [entry(1, "쏭")],
        me: { rank: 64, weekly_xp: 7, streak: 1, nickname: null, avatar_key: "a05", public: true },
      }),
      "내닉네임",
    );
    expect(view.myRow?.nickname).toBe("내닉네임");
  });

  it("이번 주 XP 가 없으면 내 줄 대신 안내를 띄운다", () => {
    const view = globalRankingView(
      parsed({
        entries: [entry(1, "쏭")],
        me: { rank: null, weekly_xp: 0, streak: 0, nickname: "나", avatar_key: "a01", public: true },
      }),
      "나",
    );
    expect(view.myRow).toBeNull();
    expect(view.noXp).toBe(true);
  });

  it("비공개면 숨겨져 있다고 알린다 (내 순위는 계속 보여 준다)", () => {
    const view = globalRankingView(
      parsed({
        entries: [entry(1, "쏭")],
        me: { rank: 12, weekly_xp: 300, streak: 2, nickname: "나", avatar_key: "a02", public: false },
      }),
      "나",
    );
    expect(view.hidden).toBe(true);
    expect(view.myRow?.rank).toBe(12);
  });

  it("아무도 순위에 오르지 않은 주", () => {
    const view = globalRankingView(
      parsed({
        entries: [],
        total_ranked: 0,
        me: { rank: null, weekly_xp: 0, streak: 0, nickname: "나", avatar_key: "a01", public: true },
      }),
      "나",
    );
    expect(view.empty).toBe(true);
    expect(view.noXp).toBe(true);
  });

  it("꼬리말: 전체 인원과 보여 준 인원을 구분한다", () => {
    expect(globalRankingFootnote({ entries: [], totalRanked: 0 })).toContain("아직 순위에 오른 사람이 없어요");
    expect(globalRankingFootnote({ entries: parsed().entries, totalRanked: 3 })).toContain("3명을 모두");
    expect(globalRankingFootnote({ entries: parsed().entries, totalRanked: 64 })).toContain("64명 중 상위 3명");
  });
});

describe("공개 여부 응답 해석", () => {
  it("ok 는 boolean 이 있어야 하고, 모르는 status 는 null", () => {
    expect(parseRankingPublic({ status: "ok", public: false })).toEqual({ status: "ok", isPublic: false });
    expect(parseRankingPublic({ status: "ok", public: true })).toEqual({ status: "ok", isPublic: true });
    expect(parseRankingPublic({ status: "ok" })).toBeNull();
    expect(parseRankingPublic({ status: "ok", public: "yes" })).toBeNull();
    expect(parseRankingPublic({ status: "weird" })).toBeNull();
    expect(parseRankingPublic(null)).toBeNull();
    for (const status of ["not_authenticated", "not_registered", "invalid_value"]) {
      expect(parseRankingPublic({ status })).toEqual({ status });
    }
  });
});
