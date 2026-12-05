// 홈 "오늘의 학습" 체크리스트 카드 렌더 (react-dom/server 로 문자열 렌더. 새 의존성·DOM 없음)
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TODAY_ITEM_KEYS, type TodayItemKey, type TodayProgress } from "@/lib/today/today";
import type { Level } from "@/lib/onboarding/options";
import { TodayChecklistCard } from "./TodayChecklistCard";
import type { TodayProgressState } from "./api";

const progress = (done: TodayItemKey[], reviewDue = 0): TodayProgress => ({
  today: "2026-12-05",
  done: done.length,
  total: 4,
  allDone: done.length === 4,
  reviewDue,
  items: TODAY_ITEM_KEYS.map((key) => ({ key, done: done.includes(key) })),
});

const html = (state: TodayProgressState, level: Level | null = 2) =>
  renderToStaticMarkup(<TodayChecklistCard state={state} level={level} />);

describe("오늘의 학습 카드", () => {
  it("읽는 중·실패면 카드를 그리지 않는다 (홈의 다른 카드는 영향 없음)", () => {
    expect(html({ status: "loading" })).toBe("");
    expect(html({ status: "error" })).toBe("");
  });

  it("진행률과 항목 4줄을 그린다", () => {
    const markup = html({ status: "ready", progress: progress(["review", "new_words"]) });
    expect(markup).toContain("오늘의 학습");
    expect(markup).toContain("2 / 4");
    expect(markup).toContain('style="width:50%"');
    expect((markup.match(/<li>/g) ?? [])).toHaveLength(4);
    for (const label of ["복습", "새 단어", "문장 퀴즈", "말하기 · 문장 만들기"]) {
      expect(markup, label).toContain(label);
    }
    // 네 줄 모두 기존 화면으로 이동한다
    for (const href of ["/review", "/learn/session", "/learn/sentence-quiz", "/learn/speaking"]) {
      expect(markup, href).toContain(`href="${href}"`);
    }
  });

  it("완료 여부를 색 외에 글자(완료/아직)와 체크 아이콘으로도 전달한다", () => {
    const markup = html({ status: "ready", progress: progress(["review"]) });
    expect((markup.match(/>완료<\/span>/g) ?? [])).toHaveLength(1);
    expect((markup.match(/>아직<\/span>/g) ?? [])).toHaveLength(3);
    expect((markup.match(/is-done/g) ?? [])).toHaveLength(1);
    expect((markup.match(/<svg/g) ?? [])).toHaveLength(1); // 완료한 줄에만 체크 아이콘
  });

  it("미완료가 있으면 [이어서 하기]가 첫 미완료 항목으로 간다", () => {
    const markup = html({ status: "ready", progress: progress(["review"]) });
    expect(markup).toContain("이어서 하기");
    expect(markup).toContain('<a class="btn btn-brand btn-block btn-lg" href="/learn/session">이어서 하기</a>');
  });

  it("모두 끝내면 축하 문구를 보여 주고 [이어서 하기]를 숨긴다 (보너스 XP 문구 없음)", () => {
    const markup = html({ status: "ready", progress: progress([...TODAY_ITEM_KEYS]) });
    expect(markup).toContain("오늘의 학습 완료");
    expect(markup).toContain("4 / 4");
    expect(markup).not.toContain("이어서 하기");
    expect(markup).not.toContain("XP");
  });

  it("복습 줄 문구: 대기 수 / 대기 0개 / 마감 뒤 남은 수", () => {
    expect(html({ status: "ready", progress: progress([], 12) })).toContain("복습할 단어·문장 12개");
    expect(html({ status: "ready", progress: progress([]) })).toContain("잊을 때쯤 다시 나오는 단어·문장");
    expect(html({ status: "ready", progress: progress(["review"]) })).toContain("복습할 단어·문장이 없어요");
    // 오늘 마감했는데 틀린 항목이 남아 대기 수가 0이 아닌 경우
    expect(html({ status: "ready", progress: progress(["review"], 3) })).toContain("오늘 복습을 마쳤어요");
  });

  it("Lv0 사용자에게는 안내 문구를 더한다 (모두 끝낸 뒤에는 보여 주지 않는다)", () => {
    expect(html({ status: "ready", progress: progress([]) }, 0)).toContain("입문 단계예요");
    expect(html({ status: "ready", progress: progress([]) }, 3)).not.toContain("입문 단계예요");
    expect(html({ status: "ready", progress: progress([]) }, null)).not.toContain("입문 단계예요");
    expect(html({ status: "ready", progress: progress([...TODAY_ITEM_KEYS]) }, 0)).not.toContain("입문 단계예요");
  });
});
