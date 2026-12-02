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

// 효과음을 낼 수 없어 보이는 상태(AudioContext 없음, resume 뒤에도 running 이 아님)를 이 탭(세션) 동안 기억한다.
// 설정 화면에서 "이 브라우저에서는 효과음이 안 날 수 있어요"를 보여 주는 데 쓴다.
const SOUND_UNAVAILABLE_KEY = "ssong:sound-unavailable";
const unavailableListeners = new Set<() => void>();
let unavailableInMemory = false;

function readUnavailable(): boolean {
  if (unavailableInMemory) return true;
  try {
    return window.sessionStorage.getItem(SOUND_UNAVAILABLE_KEY) === "1";
  } catch {
    return false;
  }
}

function markUnavailable(reason: string): void {
  if (unavailableInMemory) return;
  unavailableInMemory = true;
  console.warn("효과음을 낼 수 없는 상태", reason);
  try {
    window.sessionStorage.setItem(SOUND_UNAVAILABLE_KEY, "1");
  } catch {
    // 저장이 막혀도 메모리 값으로 이번 화면 이동 동안은 유지된다
  }
  unavailableListeners.forEach((l) => l());
}

function subscribeUnavailable(listener: () => void): () => void {
  unavailableListeners.add(listener);
  return () => unavailableListeners.delete(listener);
}

export function useSoundUnavailable(): boolean {
  return useSyncExternalStore(subscribeUnavailable, readUnavailable, () => false);
}

let context: AudioContext | null = null;

function audioCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ??
    null
  );
}

// resume() 이 끝나지 않는 환경(iOS 의 interrupted 상태 등)이 있어 기다리는 시간을 제한한다
const RESUME_WAIT_MS = 1000;

// 멈춰 있으면 깨우고, 그 뒤에도 running 이 아니면 한 번 기록한다. 결과 상태를 돌려준다.
// resume() 은 첫 await 전에 동기적으로 불리므로 사용자 터치 처리 안에서 부르면 된다.
async function resumeAndCheck(ctx: AudioContext): Promise<string> {
  if (ctx.state !== "running") {
    try {
      await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, RESUME_WAIT_MS))]);
    } catch {
      // 아래 상태 확인에서 기록된다
    }
  }
  const state: string = ctx.state;
  if (state !== "running") markUnavailable(`AudioContext.state=${state}`);
  return state;
}

function audio(): AudioContext | null {
  const Ctor = audioCtor();
  if (!Ctor) {
    if (typeof window !== "undefined") markUnavailable("AudioContext 없음");
    return null;
  }
  context ??= new Ctor();
  // iOS: 사용자 터치 안에서 호출되므로 여기서 깨운다
  if (context.state !== "running") void resumeAndCheck(context);
  return context;
}

// 진단 화면용: 지금 상태 (만들기 전이면 그렇게 표시)
export function audioContextStateNow(): string {
  if (!audioCtor()) return "미지원";
  return context ? context.state : "확인 전 (새로고침을 누르면 확인해요)";
}

// 진단 화면 [새로고침]용: 터치 안에서 만들고 깨운 뒤 상태를 돌려준다
export async function checkAudioContext(): Promise<string> {
  try {
    const ctx = audio();
    if (!ctx) return "미지원";
    return await resumeAndCheck(ctx);
  } catch (error) {
    return `오류: ${error instanceof Error ? error.message : String(error)}`;
  }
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

// 클릭/터치 처리 안에서 미리 깨워 둔다 (나중에 비동기로 소리를 낼 때 iOS 에서도 나도록).
// 효과음이 꺼져 있으면 아무것도 하지 않는다.
export function unlockAudio(): void {
  if (!readEnabled()) return;
  try {
    audio();
  } catch {
    // 소리는 부가 기능
  }
}

// 세트 결과의 XP 획득음 (가벼운 세 음). 제출 응답을 받은 뒤(비동기) 부르므로 새 AudioContext 를 만들지 않고,
// [결과 보기] 터치에서 unlockAudio() 로 깨워 둔 컨텍스트가 running 일 때만 낸다.
export function playXpGain(): void {
  if (!readEnabled() || !context || context.state !== "running") return;
  try {
    tone(context, 523, 0, 0.1, 0.16);
    tone(context, 659, 0.08, 0.1, 0.16);
    tone(context, 784, 0.16, 0.2, 0.18);
  } catch {
    // 소리는 부가 기능
  }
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
