"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import {
  parseMyBadges,
  parseSetFeatured,
  parseSyncBadges,
  type BadgeKey,
  type MyBadgesResult,
  type SetFeaturedResult,
  type SyncBadgesResult,
} from "@/lib/badges/badges";

// 배지는 모두 서버 RPC 로만. 조건 평가·기록·대표 배지 검증은 서버가 한다.
// 배지 RPC 가 아직 DB 에 없거나 실패해도 학습 결과·내 정보·랭킹 화면은 그대로 동작해야 한다:
// 여기 함수들은 예외를 던지지 않고 "error" 를 돌려준다.

async function callRpc<T>(name: string, parse: (raw: unknown) => T | null, args?: Record<string, unknown>) {
  try {
    const supabase = getSupabase();
    if (!supabase) return "error" as const;
    const { data, error } = await supabase.rpc(name, args);
    const parsed = error ? null : parse(data);
    if (!parsed) {
      console.warn(`${name} 실패`, error?.message ?? data);
      return "error" as const;
    }
    return parsed;
  } catch (e) {
    console.warn(`${name} 실패`, e);
    return "error" as const;
  }
}

export function syncBadges(): Promise<SyncBadgesResult | "error"> {
  return callRpc("ssong_sync_badges", parseSyncBadges);
}

export function fetchMyBadges(): Promise<MyBadgesResult | "error"> {
  return callRpc("ssong_get_my_badges", parseMyBadges);
}

export function setFeaturedBadge(key: BadgeKey | null): Promise<SetFeaturedResult | "error"> {
  return callRpc("ssong_set_featured_badge", parseSetFeatured, { p_key: key });
}

export async function markBadgesSeen(): Promise<"ok" | "error"> {
  const r = await callRpc("ssong_mark_badges_seen", (raw) =>
    typeof raw === "object" && raw !== null && (raw as { status?: unknown }).status === "ok" ? "ok" : null,
  );
  return r === "ok" ? "ok" : "error";
}

/** 새로 얻은 배지 키 목록. 실패·미가입이면 "error" (화면은 안내를 숨긴다) */
export type NewBadges = BadgeKey[] | "error";

// 같은 결과 화면에서 동기화를 두 번 부르지 않게 화면 키(세션 id 등)별로 약속을 기억한다.
// (개발 모드의 effect 두 번 실행에서도 첫 호출의 "새 배지" 결과를 잃지 않는다. 서버 호출은 멱등이다)
const syncByKey = new Map<string, Promise<NewBadges>>();

export function syncBadgesOnce(key: string): Promise<NewBadges> {
  let pending = syncByKey.get(key);
  if (!pending) {
    pending = syncBadges().then((r) => (r === "error" || r.status !== "ok" ? "error" : r.newKeys));
    syncByKey.set(key, pending);
  }
  return pending;
}

/** 결과 화면: 마감 뒤 한 번 동기화하고 새 배지를 돌려준다. 읽는 중이면 null */
export function useNewBadges(syncKey: string): NewBadges | null {
  const [loaded, setLoaded] = useState<{ key: string; result: NewBadges } | null>(null);
  useEffect(() => {
    let alive = true;
    syncBadgesOnce(syncKey).then((result) => {
      if (alive) setLoaded({ key: syncKey, result });
    });
    return () => {
      alive = false;
    };
  }, [syncKey]);
  return loaded && loaded.key === syncKey ? loaded.result : null;
}

// 홈: 오늘의 학습 4/4 일 때 앱 세션(페이지를 새로 열기 전까지)당 사용자별 한 번만 동기화한다.
const todaySynced = new Set<string>();

export function syncTodayAllOnce(userId: string): void {
  if (todaySynced.has(userId)) return;
  todaySynced.add(userId);
  void syncBadges();
}
