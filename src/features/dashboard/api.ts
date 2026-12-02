"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { parseDashboard, type Dashboard } from "@/lib/dashboard/dashboard";

// 홈 대시보드 집계는 서버 RPC 하나(ssong_get_dashboard)로 가져온다. 화면은 표시만 한다.
export async function fetchDashboard(): Promise<Dashboard | "error"> {
  const supabase = getSupabase();
  if (!supabase) return "error";
  const { data, error } = await supabase.rpc("ssong_get_dashboard");
  const parsed = error ? null : parseDashboard(data);
  if (parsed?.status !== "ok") {
    console.warn("대시보드 조회 실패", error?.message ?? data);
    return "error";
  }
  return parsed.dashboard;
}

export type DashboardState =
  | { status: "loading" }
  | { status: "error"; retry: () => void }
  | { status: "ready"; dashboard: Dashboard };

/** 화면에 들어올 때마다 한 번 읽는다 (userId 가 바뀌면 다시) */
export function useDashboard(userId: string): DashboardState {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; result: Dashboard | "error" } | null>(null);
  const key = `${userId}:${round}`;
  const retry = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    fetchDashboard().then((result) => {
      if (alive) setLoaded({ key, result });
    });
    return () => {
      alive = false;
    };
  }, [key]);

  if (!loaded || loaded.key !== key) return { status: "loading" };
  if (loaded.result === "error") return { status: "error", retry };
  return { status: "ready", dashboard: loaded.result };
}
