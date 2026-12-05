"use client";

import Link from "next/link";
import { CheckIcon } from "@/components/Icons";
import type { Level } from "@/lib/onboarding/options";
import {
  TODAY_ITEM_META,
  nextTodayHref,
  todayPercent,
  type TodayItem,
  type TodayProgress,
} from "@/lib/today/today";
import type { TodayProgressState } from "./api";

// 홈 상단 "오늘의 학습" 체크리스트. 완료 판정은 서버(ssong_get_today_progress)가 하고 여기서는 표시만 한다.
// 보너스 XP 는 없다(D-075). 상태는 색만으로 구분하지 않고 아이콘과 글자로 함께 전달한다.
// 읽는 중이거나 실패하면(RPC 가 아직 DB 에 없는 경우 포함) 카드만 숨긴다 — 홈의 다른 카드는 그대로 보인다.

/** 항목별 보조 문구. 복습 항목만 대기 수·완료 사유에 따라 바뀐다 */
function itemHint(item: TodayItem, progress: TodayProgress): string {
  if (item.key !== "review") return TODAY_ITEM_META[item.key].hint;
  if (progress.reviewDue === 0) return item.done ? "복습할 단어·문장이 없어요" : TODAY_ITEM_META.review.hint;
  if (item.done) return `오늘 복습을 마쳤어요 · 남은 ${progress.reviewDue}개는 더 해도 좋아요`;
  return `복습할 단어·문장 ${progress.reviewDue}개`;
}

function ChecklistRow({ item, progress }: { item: TodayItem; progress: TodayProgress }) {
  const meta = TODAY_ITEM_META[item.key];
  return (
    <li>
      <Link href={meta.href} className={`today-task${item.done ? " is-done" : ""}`}>
        <span className="today-task-mark" aria-hidden="true">
          {item.done ? <CheckIcon width={16} height={16} /> : null}
        </span>
        <span className="today-task-text">
          <span className="today-task-label">{meta.label}</span>
          <span className="muted small">{itemHint(item, progress)}</span>
        </span>
        <span className={`chip ${item.done ? "chip-brand" : "chip-muted"}`}>{item.done ? "완료" : "아직"}</span>
      </Link>
    </li>
  );
}

export function TodayChecklistCard({ state, level }: { state: TodayProgressState; level: Level | null }) {
  if (state.status !== "ready") return null;
  const { progress } = state;
  const next = nextTodayHref(progress);
  const percent = todayPercent(progress);
  return (
    <section className="card today-checklist" aria-labelledby="today-checklist-title">
      <div className="row row-between">
        <h2 id="today-checklist-title">오늘의 학습</h2>
        <span className={`chip ${progress.allDone ? "chip-brand" : "chip-info"}`}>
          <span className="sr-only">완료 </span>
          {progress.done} / {progress.total}
        </span>
      </div>
      <span className="progress" aria-hidden="true">
        <span style={{ width: `${percent}%` }} />
      </span>
      {level === 0 && !progress.allDone ? (
        <p className="muted small">입문 단계예요. 하나씩만 눌러 보면 충분해요. 순서대로 하지 않아도 괜찮아요.</p>
      ) : null}
      <ul className="today-tasks">
        {progress.items.map((item) => (
          <ChecklistRow key={item.key} item={item} progress={progress} />
        ))}
      </ul>
      {progress.allDone ? (
        <p className="notice notice-success" aria-live="polite">
          오늘의 학습 완료! 네 가지를 모두 끝냈어요.
        </p>
      ) : (
        <Link href={next ?? "/learn/"} className="btn btn-brand btn-block btn-lg">
          이어서 하기
        </Link>
      )}
    </section>
  );
}
