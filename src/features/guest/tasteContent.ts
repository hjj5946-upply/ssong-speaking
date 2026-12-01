import { TASTE_SETS } from "@content/taste";
import type { LangId, Level, PurposeId } from "@/lib/onboarding/options";
import { resolveTasteKey, validateTasteSet, type TasteSet } from "@/lib/taste/content";

const AVAILABLE = new Set(Object.keys(TASTE_SETS));

// 고른 (언어, 목적, 레벨)의 맛보기 세트. 정적 번들에서 읽으므로 서버 요청이 없다.
// 파일이 없으면 daily 로 폴백하고, 그 사실은 개발 콘솔에만 남긴다.
export function loadTasteSet(lang: LangId, purpose: PurposeId, level: Level): TasteSet | null {
  const resolved = resolveTasteKey(AVAILABLE, lang, purpose, level);
  const dev = process.env.NODE_ENV === "development";
  if (!resolved) {
    if (dev) console.warn(`[맛보기] ${lang}/${purpose}/${level} 와 폴백 대상 콘텐츠가 모두 없어요`);
    return null;
  }
  if (resolved.fallback && dev) {
    console.info(`[맛보기] ${lang}/${purpose}/${level} 이 없어 ${resolved.key} 로 폴백했어요`);
  }
  const raw = TASTE_SETS[resolved.key];
  const errors = validateTasteSet(raw, resolved.key);
  if (errors.length > 0) {
    if (dev) console.warn(`[맛보기] ${resolved.key} 형식 오류`, errors);
    return null;
  }
  return raw as TasteSet;
}
