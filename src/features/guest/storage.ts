"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  GUEST_STORAGE_KEY,
  applyGuestPatch,
  clearPendingSettings,
  parseGuestState,
  serializeGuestState,
  type GuestPatch,
  type GuestState,
} from "@/lib/guest/state";

// 게스트 상태 저장소: localStorage 키 하나(ssong_guest_v1).
// 사파리 등에서 저장소 접근이 막히면(예외) 이 탭의 메모리에만 두고 흐름은 계속 진행한다.

const listeners = new Set<() => void>();
let memoryValue: string | null = null;
let storageBroken = false;

function readRaw(): string | null {
  if (!storageBroken) {
    try {
      return window.localStorage.getItem(GUEST_STORAGE_KEY);
    } catch {
      storageBroken = true;
    }
  }
  return memoryValue;
}

function writeRaw(value: string): void {
  memoryValue = value;
  if (!storageBroken) {
    try {
      window.localStorage.setItem(GUEST_STORAGE_KEY, value);
    } catch {
      storageBroken = true;
    }
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // 다른 탭에서 바꾼 값도 반영
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === GUEST_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

// 정적 HTML(서버 스냅샷)에는 저장소가 없으므로 "아직 모름"
const NOT_LOADED = undefined;

/** 게스트 상태. 브라우저 저장소를 읽기 전(첫 렌더)에는 null */
export function useGuestState(): GuestState | null {
  const raw = useSyncExternalStore<string | null | undefined>(subscribe, readRaw, () => NOT_LOADED);
  return useMemo(() => (raw === NOT_LOADED ? null : parseGuestState(raw)), [raw]);
}

export function readGuestState(): GuestState {
  return parseGuestState(readRaw());
}

export function updateGuestState(patch: GuestPatch): void {
  writeRaw(serializeGuestState(applyGuestPatch(readGuestState(), patch, new Date())));
}

/** 로그인 후 이관이 끝났거나 버릴 때: 선택값만 지운다(맛보기 완료 표시는 유지) */
export function clearPendingGuestSettings(): void {
  writeRaw(serializeGuestState(clearPendingSettings(readGuestState(), new Date())));
}
