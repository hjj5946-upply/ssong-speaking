"use client";

import { useEffect } from "react";
import { BASE_PATH } from "@/lib/basePath";

// 홈 화면 설치 가능성을 위한 최소 service worker 등록 (오프라인 캐싱 없음)
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register(`${BASE_PATH}/sw.js`, { scope: `${BASE_PATH}/` })
      .catch((error) => console.warn("service worker 등록 실패", error));
  }, []);

  return null;
}
