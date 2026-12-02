// 레벨 테스트 문항 풀: 형식 검사, 레벨별 출제, 4지선다 보기 만들기 (순수 함수).
import { isLangId, isLevel, LEVELS, type LangId, type Level } from "@/lib/onboarding/options";
import { shuffle, type Rng } from "@/lib/random";

/** 영어 단어 → 한국어 뜻 고르기 한 문항 */
export type PlacementQuestion = { id: string; level: Level; word: string; meaning: string };

export type PlacementBank = {
  /** 개발·검증용 임시 데이터이면 true */
  dev?: boolean;
  lang: LangId;
  questions: PlacementQuestion[];
};

export const CHOICE_COUNT = 4;
/** 레벨마다 최소 문항 수. 계단식 8문항에서 한 레벨이 최대 6번 나오므로(전부 오답 → Lv0) 6개면 반복이 없다 */
export const MIN_QUESTIONS_PER_LEVEL = 6;

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

// 정적 JSON 을 검사한다. 문제가 있으면 사람이 읽을 수 있는 오류 목록을 돌려준다.
export function validatePlacementBank(raw: unknown): string[] {
  const errors: string[] = [];
  if (typeof raw !== "object" || raw === null) return ["객체가 아니에요"];
  const bank = raw as Record<string, unknown>;
  if (!isLangId(bank.lang)) errors.push("lang 값이 올바르지 않아요");
  if (bank.dev !== undefined && typeof bank.dev !== "boolean") errors.push("dev 는 true/false 여야 해요");
  if (!Array.isArray(bank.questions)) return [...errors, "questions 배열이 없어요"];

  const ids = new Set<string>();
  bank.questions.forEach((item: unknown, index) => {
    const q = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const where = `questions[${index}]`;
    if (!nonEmptyString(q.id)) errors.push(`${where}.id 가 비었어요`);
    else if (ids.has(q.id)) errors.push(`${where}.id(${q.id}) 가 중복이에요`);
    else ids.add(q.id);
    if (!isLevel(q.level)) errors.push(`${where}.level 은 0~5 정수여야 해요`);
    if (!nonEmptyString(q.word)) errors.push(`${where}.word 가 비었어요`);
    if (!nonEmptyString(q.meaning)) errors.push(`${where}.meaning 이 비었어요`);
  });

  for (const level of LEVELS) {
    const count = bank.questions.filter(
      (item: unknown) => (item as Record<string, unknown> | null)?.level === level,
    ).length;
    if (count < MIN_QUESTIONS_PER_LEVEL) {
      errors.push(`Lv${level} 문항이 ${count}개예요 (최소 ${MIN_QUESTIONS_PER_LEVEL}개)`);
    }
  }
  return errors;
}

// 해당 레벨에서 아직 안 낸 문항을 고른다. 다 냈으면 같은 레벨에서 다시 낸다(풀이 작을 때).
export function pickQuestion(
  bank: PlacementBank,
  level: Level,
  usedIds: ReadonlySet<string>,
  rng: Rng,
): PlacementQuestion | null {
  const atLevel = bank.questions.filter((q) => q.level === level);
  const fresh = atLevel.filter((q) => !usedIds.has(q.id));
  const pool = fresh.length > 0 ? fresh : atLevel;
  if (pool.length === 0) return null;
  return pool[Math.floor(rng() * pool.length)] ?? null;
}

// 정답 + 오답 3개를 섞은 보기. 오답은 같은 레벨 풀에서 먼저 뽑고,
// 모자라면(레벨당 3문항뿐인 경우 등) 가까운 레벨에서 채운다. 같은 뜻은 두 번 넣지 않는다.
export function buildChoices(
  bank: PlacementBank,
  question: PlacementQuestion,
  rng: Rng,
  count: number = CHOICE_COUNT,
): string[] {
  const picked = new Set<string>([question.meaning]);
  const distractors: string[] = [];
  const maxDistance = LEVELS.length;
  for (let distance = 0; distance <= maxDistance && distractors.length < count - 1; distance += 1) {
    const candidates = bank.questions.filter(
      (q) => q.id !== question.id && Math.abs(q.level - question.level) === distance,
    );
    for (const candidate of shuffle(candidates, rng)) {
      if (distractors.length >= count - 1) break;
      if (picked.has(candidate.meaning)) continue;
      picked.add(candidate.meaning);
      distractors.push(candidate.meaning);
    }
  }
  return shuffle([question.meaning, ...distractors], rng);
}
