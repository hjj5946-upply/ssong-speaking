// 온보딩 선택지(언어·목적·수준)의 식별자와 화면 문구.
// 식별자는 DB 함수 ssong_save_settings 의 검증 목록과 같아야 한다.

export const LANG_IDS = ["en", "ja", "ko"] as const;
export type LangId = (typeof LANG_IDS)[number];

export const PURPOSE_IDS = ["daily", "travel", "vocab", "business", "exam"] as const;
export type PurposeId = (typeof PURPOSE_IDS)[number];

export const LEVELS = [0, 1, 2, 3, 4, 5] as const;
export type Level = (typeof LEVELS)[number];
export const MIN_LEVEL: Level = 0;
export const MAX_LEVEL: Level = 5;

export type LangOption = {
  id: LangId;
  /** 그 언어로 쓴 이름 */
  nativeName: string;
  /** 한국어 이름 (보조 설명·스크린리더용) */
  koreanName: string;
  available: boolean;
};

// 화면 맨 위에 이 순서대로 보인다. 지금은 영어만 선택 가능.
export const LANG_OPTIONS: readonly LangOption[] = [
  { id: "en", nativeName: "English", koreanName: "영어", available: true },
  { id: "ja", nativeName: "日本語", koreanName: "일본어", available: false },
  { id: "ko", nativeName: "한국어", koreanName: "한국어", available: false },
];

export type PurposeOption = { id: PurposeId; title: string; body: string };

export const PURPOSE_OPTIONS: readonly PurposeOption[] = [
  { id: "daily", title: "일상 회화", body: "일상에서 쓰는 말을 익혀요" },
  { id: "travel", title: "여행 회화", body: "여행지에서 바로 쓰는 표현" },
  { id: "vocab", title: "단어 공부", body: "단어를 집중해서 외워요" },
  { id: "business", title: "비즈니스", body: "일과 회의에서 쓰는 표현" },
  { id: "exam", title: "시험 대비", body: "시험에 나오는 단어와 표현" },
];

export type LevelOption = { level: Level; body: string };

export const LEVEL_OPTIONS: readonly LevelOption[] = [
  { level: 0, body: "영어가 처음이에요(알파벳부터)" },
  { level: 1, body: "아주 쉬운 단어와 짧은 말" },
  { level: 2, body: "간단한 일상 대화" },
  { level: 3, body: "대화는 되는데 표현이 부족해요" },
  { level: 4, body: "일·여행에서 대부분 소통돼요" },
  { level: 5, body: "자유롭게 말하고 싶어요(고급)" },
];

export function isLangId(value: unknown): value is LangId {
  return typeof value === "string" && (LANG_IDS as readonly string[]).includes(value);
}

export function isPurposeId(value: unknown): value is PurposeId {
  return typeof value === "string" && (PURPOSE_IDS as readonly string[]).includes(value);
}

export function isLevel(value: unknown): value is Level {
  return typeof value === "number" && Number.isInteger(value) && value >= MIN_LEVEL && value <= MAX_LEVEL;
}

export function isSelectableLang(value: unknown): value is LangId {
  return isLangId(value) && LANG_OPTIONS.some((option) => option.id === value && option.available);
}

export function langLabel(id: LangId): string {
  return LANG_OPTIONS.find((option) => option.id === id)?.koreanName ?? id;
}

export function purposeLabel(id: PurposeId): string {
  return PURPOSE_OPTIONS.find((option) => option.id === id)?.title ?? id;
}

export function levelLabel(level: Level): string {
  return `Lv${level}`;
}
