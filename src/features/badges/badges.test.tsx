// 배지 화면 렌더 (react-dom/server 로 문자열 렌더. 새 의존성·DOM 없음, 스냅샷 아님)
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BadgeIcon } from "@/components/BadgeIcon";
import { BADGE_KEYS, type BadgeState, type MyBadges } from "@/lib/badges/badges";
import { BadgeCollectionView } from "./BadgeCollectionCard";
import { NewBadgesView } from "./NewBadgesNotice";

const states = (over: Partial<Record<(typeof BADGE_KEYS)[number], Partial<BadgeState>>> = {}): BadgeState[] =>
  BADGE_KEYS.map((key) => ({ key, earned: false, earnedAt: null, isNew: false, progress: null, ...over[key] }));

const view = (data: MyBadges, selected: MyBadges["featured"] = null) =>
  renderToStaticMarkup(
    <BadgeCollectionView
      data={data}
      selected={selected}
      onSelect={() => {}}
      onToggleFeatured={() => {}}
      busy={false}
      message={null}
    />,
  );

describe("결과 화면 새 배지 안내", () => {
  it("읽는 중·실패·0개면 아무것도 그리지 않는다", () => {
    expect(renderToStaticMarkup(<NewBadgesView result={null} />)).toBe("");
    expect(renderToStaticMarkup(<NewBadgesView result="error" />)).toBe("");
    expect(renderToStaticMarkup(<NewBadgesView result={[]} />)).toBe("");
  });

  it("1개: 이름 한 줄 + 내 배지 링크", () => {
    const html = renderToStaticMarkup(<NewBadgesView result={["spell_first"]} />);
    expect(html).toContain("새 배지: 첫 철자");
    expect(html).toContain('role="status"');
    expect(html).toMatch(/href="\/me\/?#badges"/);
  });

  it("4개 이상: 세 이름 + 외 N개", () => {
    const html = renderToStaticMarkup(<NewBadgesView result={["streak_3", "streak_7", "friend_1", "week_300"]} />);
    expect(html).toContain("새 배지: 사흘 연속, 일주일 개근, 첫 친구 외 1개");
    expect(html).not.toContain("알찬 한 주");
  });
});

describe("내 배지 격자", () => {
  it("카테고리 8개, 28칸. 잠긴 배지는 조건과 진행도, 얻은 배지는 버튼 + NEW 글자", () => {
    const html = view({
      badges: states({
        words_50: { progress: { current: 37, target: 50 } },
        friend_1: { earned: true, earnedAt: "2026-12-08T01:00:00Z", isNew: true },
        streak_3: { earned: true, earnedAt: "2026-12-01T01:00:00Z" },
      }),
      featured: "streak_3",
      earnedCount: 2,
      total: 28,
    });
    expect(html.match(/class="badge-group"/g)).toHaveLength(8);
    expect(html.match(/<svg/g)).toHaveLength(28);
    expect(html).toContain("37/50");
    expect(html).toContain("단어 50개 학습하기");
    expect(html.match(/>NEW</g)).toHaveLength(1);
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).toContain("대표 배지: 사흘 연속");
    expect(html).toContain(">대표<");
    expect(html).toContain("잠김");
    // 잠긴 배지 아이콘은 점선
    expect(html.match(/stroke-dasharray="4 3"/g)).toHaveLength(26);
  });

  it("얻은 배지를 고르면 자세히 보기와 대표 설정·해제 버튼", () => {
    const data: MyBadges = {
      badges: states({ friend_1: { earned: true, earnedAt: "2026-12-08T01:00:00Z" } }),
      featured: null,
      earnedCount: 1,
      total: 28,
    };
    expect(view(data, "friend_1")).toContain("대표로 설정");
    expect(view({ ...data, featured: "friend_1" }, "friend_1")).toContain("대표 해제");
    expect(view(data, null)).not.toContain("대표로 설정");
  });
});

describe("배지 아이콘", () => {
  it("읽을 이름: 기본·잠김·직접 지정, 장식용이면 숨김", () => {
    expect(renderToStaticMarkup(<BadgeIcon badgeKey="streak_7" />)).toContain('aria-label="일주일 개근 배지"');
    expect(renderToStaticMarkup(<BadgeIcon badgeKey="streak_7" locked />)).toContain('aria-label="일주일 개근 배지 (잠김)"');
    expect(renderToStaticMarkup(<BadgeIcon badgeKey="streak_7" size="xs" title="대표 배지: 일주일 개근" />)).toContain(
      'width="20"',
    );
    const deco = renderToStaticMarkup(<BadgeIcon badgeKey="streak_7" decorative />);
    expect(deco).toContain('aria-hidden="true"');
    expect(deco).not.toContain("aria-label");
  });

  it("SVG 안에 hex 색이 없다 (토큰 변수만)", () => {
    for (const key of BADGE_KEYS) expect(renderToStaticMarkup(<BadgeIcon badgeKey={key} />)).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});

describe("실패해도 안전", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@/lib/supabase/client");
  });

  it("Supabase 설정이 없으면 동기화는 error 를 돌려주고 예외를 던지지 않는다", async () => {
    const api = await import("./api");
    await expect(api.syncBadgesOnce("k1")).resolves.toBe("error");
    await expect(api.fetchMyBadges()).resolves.toBe("error");
    await expect(api.markBadgesSeen()).resolves.toBe("error");
  });

  it("RPC 가 없거나(오류) 예외를 던져도 error, 같은 키는 한 번만 부른다", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: "function does not exist" } })
      .mockRejectedValueOnce(new Error("network"));
    vi.doMock("@/lib/supabase/client", () => ({ getSupabase: () => ({ rpc }) }));
    const api = await import("./api");
    expect(await api.syncBadgesOnce("s1")).toBe("error");
    expect(await api.syncBadgesOnce("s1")).toBe("error");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(await api.syncBadgesOnce("s2")).toBe("error");
    expect(rpc).toHaveBeenCalledTimes(2);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("정상 응답이면 새 배지 키", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { status: "ok", new: [{ key: "friend_1" }] }, error: null });
    vi.doMock("@/lib/supabase/client", () => ({ getSupabase: () => ({ rpc }) }));
    const api = await import("./api");
    expect(await api.syncBadgesOnce("s3")).toEqual(["friend_1"]);
    expect(rpc).toHaveBeenCalledWith("ssong_sync_badges", undefined);
  });
});
