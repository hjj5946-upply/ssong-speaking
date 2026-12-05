"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { parseTodayProgress, type TodayProgress } from "@/lib/today/today";

// "오늘의 학습" 체크리스트는 읽기 전용 RPC 하나(ssong_get_today_progress)로 가져온다.
// 이 RPC 가 아직 DB 에 없거나 실패하면 "error" 를 돌려주고 화면은 카드만 숨긴다(홈 전체는 그대로).

export async function fetchTodayProgress(): Promise<TodayProgress | "error"> {
  const supabase = getSupabase();
  if (!supabase) return "error";
  const { data, error } = await supabase.rpc("ssong_get_today_progress");
  const parsed = error ? null : parseTodayProgress(data);
  if (parsed?.status !== "ok") {
    console.warn("오늘의 학습 조회 실패", error?.message ?? data);
    return "error";
  }
  return parsed.progress;
}

export type TodayProgressState = { status: "loading" } | { status: "error" } | { status: "ready"; progress: TodayProgress };

/** 화면에 들어올 때마다 한 번 읽는다 (userId 가 바뀌면 다시). 실패해도 다시 시도 버튼을 두지 않는다 */
export function useTodayProgress(userId: string): TodayProgressState {
  const [loaded, setLoaded] = useState<{ key: string; result: TodayProgress | "error" } | null>(null);

  useEffect(() => {
    let alive = true;
    fetchTodayProgress().then((result) => {
      if (alive) setLoaded({ key: userId, result });
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  if (!loaded || loaded.key !== userId) return { status: "loading" };
  if (loaded.result === "error") return { status: "error" };
  return { status: "ready", progress: loaded.result };
}
