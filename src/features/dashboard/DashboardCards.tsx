"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { BoltIcon, FlameIcon } from "@/components/Icons";
import { streakMessage, type Effort } from "@/lib/gamification/gamification";
import {
  GRASS_LEGEND,
  buildGrassWeeks,
  progressPercent,
  reviewStartHref,
  type Dashboard,
  type GrassCell,
} from "@/lib/dashboard/dashboard";
import { levelLabel, type Level } from "@/lib/onboarding/options";
import type { DashboardState } from "./api";

// 홈·복습 탭의 대시보드 카드. 숫자는 모두 서버 집계(ssong_get_dashboard) 값을 표시만 한다.

export function DashboardError({ state }: { state: DashboardState }) {
  if (state.status !== "error") return null;
  return (
    <div className="stack">
      <p role="alert" className="notice notice-error">
        학습 현황을 불러오지 못했어요.
      </p>
      <button type="button" className="btn" onClick={state.retry}>
        다시 시도
      </button>
    </div>
  );
}

/** 복습 탭 "단어": 복습 대기 수 + [복습 시작]. 대기 0이면 학습 탭으로 안내 */
export function ReviewCard({ due }: { due: number | null }) {
  return (
    <section className="card" aria-labelledby="review-card-title">
      <h2 id="review-card-title">오늘의 단어 복습</h2>
      {due === null ? (
        <p className="today-count" aria-live="polite">
          복습할 단어 <strong>…</strong>개
        </p>
      ) : due > 0 ? (
        <>
          <p className="today-count" aria-live="polite">
            복습할 단어 <strong>{due}</strong>개
          </p>
          <p className="muted">잊을 때쯤 다시 나오는 단어예요. 한 세트는 최대 10개예요.</p>
          <Link href="/review/session/" className="btn btn-brand btn-block btn-lg">
            단어 복습 시작
          </Link>
        </>
      ) : (
        <>
          <p className="option-card-title" aria-live="polite">
            오늘 복습할 단어가 없어요
          </p>
          <p className="muted">새 단어를 배우면 잊을 때쯤 여기서 다시 보여 드려요.</p>
          <Link href="/learn/" className="btn btn-block btn-lg">
            학습하러 가기
          </Link>
        </>
      )}
    </section>
  );
}

/** 복습 탭 "문장": 복습할 문장 수 + [문장 복습 시작]. 대기 0이면 문장 퀴즈로 안내 */
export function SentenceReviewCard({ due }: { due: number | null }) {
  return (
    <section className="card" aria-labelledby="sentence-review-card-title">
      <h2 id="sentence-review-card-title">오늘의 문장 복습</h2>
      {due === null ? (
        <p className="today-count" aria-live="polite">
          복습할 문장 <strong>…</strong>개
        </p>
      ) : due > 0 ? (
        <>
          <p className="today-count" aria-live="polite">
            복습할 문장 <strong>{due}</strong>개
          </p>
          <p className="muted">문장 퀴즈에서 푼 문장이 잊을 때쯤 다시 나와요. 한 세트는 최대 10개예요.</p>
          <Link href="/review/sentences/" className="btn btn-brand btn-block btn-lg">
            문장 복습 시작
          </Link>
        </>
      ) : (
        <>
          <p className="option-card-title" aria-live="polite">
            오늘 복습할 문장이 없어요
          </p>
          <p className="muted">문장 퀴즈를 풀면 잊을 때쯤 여기서 다시 보여 드려요.</p>
          <Link href="/learn/sentence-quiz/" className="btn btn-block btn-lg">
            문장 퀴즈 풀기
          </Link>
        </>
      )}
    </section>
  );
}

/** 홈: 복습 대기 수(단어 + 문장 합산) + [복습 시작]. 대기 0이면 학습 탭으로 안내 */
export function HomeReviewCard({ words, sentences }: { words: number | null; sentences: number | null }) {
  const total = words === null || sentences === null ? null : words + sentences;
  return (
    <section className="card" aria-labelledby="review-card-title">
      <h2 id="review-card-title">오늘의 복습</h2>
      {total === null ? (
        <p className="today-count" aria-live="polite">
          복습할 단어·문장 <strong>…</strong>개
        </p>
      ) : total > 0 ? (
        <>
          <p className="today-count" aria-live="polite">
            복습할 단어·문장 <strong>{total}</strong>개
          </p>
          <p className="muted">
            단어 {words}개 · 문장 {sentences}개. 잊을 때쯤 다시 나오는 것들이에요.
          </p>
          <Link href={reviewStartHref(words ?? 0, sentences ?? 0)} className="btn btn-brand btn-block btn-lg">
            복습 시작
          </Link>
        </>
      ) : (
        <>
          <p className="option-card-title" aria-live="polite">
            오늘 복습할 단어·문장이 없어요
          </p>
          <p className="muted">새로 배우면 잊을 때쯤 여기서 다시 보여 드려요.</p>
          <Link href="/learn/" className="btn btn-block btn-lg">
            학습하러 가기
          </Link>
        </>
      )}
    </section>
  );
}

/** 누적 학습 단어 + 레벨별 진척 (현재 배우는 언어) */
export function ProgressCard({ dashboard, currentLevel }: { dashboard: Dashboard; currentLevel: Level | null }) {
  return (
    <section className="card" aria-labelledby="progress-title">
      <div className="row row-between">
        <h2 id="progress-title">학습 현황</h2>
        {currentLevel !== null ? <span className="chip chip-info">내 수준 {levelLabel(currentLevel)}</span> : null}
      </div>
      <p className="today-count">
        지금까지 배운 단어 <strong>{dashboard.learnedWords}</strong>개
      </p>
      <ul className="level-progress">
        {dashboard.levels.map((item) => {
          const percent = progressPercent(item.learned, item.total);
          return (
            <li key={item.level}>
              <span className={`level-badge${item.level === currentLevel ? " is-current" : ""}`}>
                {levelLabel(item.level)}
                {item.level === currentLevel ? <span className="sr-only"> (내 수준)</span> : null}
              </span>
              <span className="progress level-progress-bar" aria-hidden="true">
                <span style={{ width: `${percent}%` }} />
              </span>
              <span className="level-progress-count">
                <span className="sr-only">{levelLabel(item.level)}: 전체 {item.total}개 중 </span>
                {item.learned} / {item.total}
                <span className="sr-only">개 학습</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const ROW_LABELS = ["월", "", "수", "", "금", "", ""] as const;
const KEY_STEP: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };

/** 최근 12주 학습 잔디: 열 = 주(월~일), 칸 = 하루. 칸을 누르면 날짜·학습 수를 보여 준다 */
export function GrassCard({ dashboard }: { dashboard: Dashboard }) {
  const weeks = useMemo(
    () => buildGrassWeeks(dashboard.grassStart, dashboard.today, dashboard.grass),
    [dashboard.grassStart, dashboard.today, dashboard.grass],
  );
  // 열 우선 순서(주 → 요일). 화살표 이동과 CSS grid(열 방향 채움)가 같은 순서를 쓴다
  const cells = useMemo(() => weeks.flat(), [weeks]);
  const [selected, setSelected] = useState(dashboard.today);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const selectedCell = cells.find((c) => c.date === selected) ?? cells.find((c) => c.date === dashboard.today);
  const activeDays = cells.filter((c) => !c.future && c.count > 0).length;

  const onKeyDown = (event: React.KeyboardEvent, cell: GrassCell) => {
    const step = KEY_STEP[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const index = cells.findIndex((c) => c.date === cell.date);
    const target = cells[index + step];
    if (!target || target.future) return;
    setSelected(target.date);
    buttons.current.get(target.date)?.focus();
  };

  return (
    <section className="card" aria-labelledby="grass-title">
      <div className="row row-between">
        <h2 id="grass-title">최근 12주 학습</h2>
        <span className="muted small">{activeDays}일 학습</span>
      </div>
      <div className="grass" role="group" aria-label="날짜별 학습 기록. 화살표 키로 날짜를 옮길 수 있어요">
        {ROW_LABELS.map((label, i) => (
          <span key={`row-${i}`} className="grass-row-label" aria-hidden="true">
            {label}
          </span>
        ))}
        {cells.map((cell) =>
          cell.future ? (
            <span key={cell.date} className="grass-cell grass-future" aria-hidden="true" />
          ) : (
            <button
              key={cell.date}
              ref={(el) => {
                if (el) buttons.current.set(cell.date, el);
                else buttons.current.delete(cell.date);
              }}
              type="button"
              className={`grass-cell grass-l${cell.level}${cell.date === selectedCell?.date ? " is-selected" : ""}`}
              tabIndex={cell.date === selectedCell?.date ? 0 : -1}
              aria-label={cell.label}
              aria-current={cell.date === dashboard.today ? "date" : undefined}
              onClick={() => setSelected(cell.date)}
              onKeyDown={(e) => onKeyDown(e, cell)}
            />
          ),
        )}
      </div>
      <p className="grass-detail" aria-live="polite">
        {selectedCell?.label}
      </p>
      <div className="grass-legend" aria-label="색 범례 (하루 학습한 단어 수 + 말하기·문장 만들기·문장 퀴즈로 푼 문장 수)">
        <span className="muted small">적음</span>
        {GRASS_LEGEND.map((item) => (
          <span key={item.level} className="grass-legend-item small">
            <span className={`grass-cell grass-l${item.level}`} aria-hidden="true" />
            {item.label}
          </span>
        ))}
        <span className="muted small">많음</span>
      </div>
    </section>
  );
}

/** 연속 출석(불꽃 + 일수) + 오늘·이번 주 XP. 숫자는 서버 집계, 색 외에 아이콘·글자로 전달한다 */
export function EffortCard({ effort }: { effort: Effort }) {
  return (
    <section className="card effort-card" aria-labelledby="effort-title">
      <h2 id="effort-title" className="sr-only">
        연속 출석과 XP
      </h2>
      <div className="effort-streak">
        <span className="effort-streak-icon" aria-hidden="true">
          <FlameIcon width={28} height={28} />
        </span>
        <p className="effort-streak-text">
          <span className="muted small">연속 출석</span>
          <span>
            <strong className="effort-streak-num">{effort.streak}</strong>일
          </span>
        </p>
        <span className={`chip ${effort.attendedToday ? "chip-streak" : "chip-muted"}`}>
          {effort.attendedToday ? "오늘 출석" : "오늘 아직"}
        </span>
      </div>
      <p className="effort-message">{streakMessage(effort)}</p>
      <dl className="effort-xp">
        <div>
          <dt>
            <BoltIcon className="xp-icon" /> 오늘 XP
          </dt>
          <dd>
            <strong>{effort.todayXp}</strong> XP
          </dd>
        </div>
        <div>
          <dt>
            <BoltIcon className="xp-icon" /> 이번 주 XP
          </dt>
          <dd>
            <strong>{effort.weekXp}</strong> XP
          </dd>
        </div>
      </dl>
    </section>
  );
}
