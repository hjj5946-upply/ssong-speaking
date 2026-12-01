"use client";

import { useSyncExternalStore } from "react";

// 정답/오답 효과음. 파일 없이 Web Audio 로 짧은 음을 만든다.
// 설정은 이 기기에만 저장(localStorage "ssong:sound"), 기본값은 켬(D-047).

const SOUND_KEY = "ssong:sound";
const listeners = new Set<() => void>();

function readEnabled(): boolean {
  try {
    return window.localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_KEY, enabled ? "on" : "off");
  } catch {
    // 저장이 막혀도 이번 화면에서는 반영되지 않을 뿐 학습은 계속된다
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(subscribe, readEnabled, () => true);
}

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  // iOS: 사용자 터치 안에서 호출되므로 여기서 깨운다
  if (context.state === "suspended") void context.resume();
  return context;
}

function tone(ctx: AudioContext, frequency: number, start: number, duration: number, volume: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
  gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + duration + 0.02);
}

// 반드시 클릭/터치 처리 안에서 부른다. 실패해도 조용히 넘어간다.
export function playFeedback(correct: boolean): void {
  if (!readEnabled()) return;
  try {
    const ctx = audio();
    if (!ctx) return;
    if (correct) {
      tone(ctx, 660, 0, 0.12, 0.2);
      tone(ctx, 990, 0.1, 0.18, 0.2);
    } else {
      tone(ctx, 220, 0, 0.25, 0.18);
    }
  } catch {
    // 소리는 부가 기능
  }
}
