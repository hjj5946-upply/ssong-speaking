// 문장 시드: content/sentences/{lang}/{level}.json → 멱등 SQL. 단어 시드(src/lib/learn/wordSeed.ts)와 같은 방식.
// 문장은 content_key 기준 upsert(내용 갱신), 트랙은 추가만(제거는 별도 마이그레이션, R-21 과 같은 규칙).
// scripts/gen-sentence-seed.mjs 가 Node 의 타입 제거 실행으로 이 파일을 직접 불러오므로
// 경로 별칭(@/…)·다른 .ts 파일 import 와 enum 같은 실행 코드가 있는 TS 문법을 쓰지 않는다.
// (그래서 언어·트랙 허용 값을 wordSeed.ts 에서 가져오지 않고 여기 다시 적는다. 바꿀 때 두 곳과 DB 제약을 같이 바꾼다.)

export const SENTENCE_SEED_LANGS = ["en", "ja", "ko"] as const;
export const SENTENCE_SEED_TRACKS = ["daily", "travel", "business", "exam"] as const;
const KEY_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

export type SeedSentence = {
  key: string;
  sentence: string;
  translation: string;
  tracks: string[];
};

export type SentenceSeedFile = {
  dev?: boolean;
  lang: string;
  level: number;
  sentences: SeedSentence[];
};

export type SentenceSeedInput = { path: string; data: unknown };

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

// 파일 경로(…/{lang}/{level}.json)에서 기대값을 읽는다
function expectedFromPath(path: string): { lang: string; level: number } | null {
  const match = /([a-z]{2})[\\/](\d)\.json$/.exec(path);
  return match ? { lang: match[1] as string, level: Number(match[2]) } : null;
}

export function validateSentenceSeedFiles(
  inputs: readonly SentenceSeedInput[],
  options: { allowDev?: boolean } = {},
): string[] {
  const errors: string[] = [];
  const keys = new Map<string, string>();
  for (const { path, data } of inputs) {
    const where = path;
    if (typeof data !== "object" || data === null) {
      errors.push(`${where}: 객체가 아니에요`);
      continue;
    }
    const file = data as Record<string, unknown>;
    const expected = expectedFromPath(path);
    if (!expected) errors.push(`${where}: 경로는 content/sentences/{lang}/{level}.json 이어야 해요`);
    if (!(SENTENCE_SEED_LANGS as readonly string[]).includes(String(file.lang))) {
      errors.push(`${where}: lang 값이 올바르지 않아요`);
    }
    if (!Number.isInteger(file.level) || (file.level as number) < 0 || (file.level as number) > 5) {
      errors.push(`${where}: level 은 0~5 정수여야 해요`);
    }
    if (expected && (file.lang !== expected.lang || file.level !== expected.level)) {
      errors.push(`${where}: 파일 위치와 내용(lang/level)이 달라요`);
    }
    if (file.dev === true && !options.allowDev) errors.push(`${where}: dev:true 파일은 시드로 만들 수 없어요`);
    if (!Array.isArray(file.sentences) || file.sentences.length === 0) {
      errors.push(`${where}: sentences 배열이 비었어요`);
      continue;
    }
    file.sentences.forEach((item: unknown, index) => {
      const s = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
      const at = `${where} sentences[${index}]`;
      if (!nonEmpty(s.key) || !KEY_PATTERN.test(s.key)) {
        errors.push(`${at}.key 는 영문 소문자·숫자·.-_ 로 써야 해요`);
      } else if (keys.has(s.key)) {
        errors.push(`${at}.key(${s.key}) 가 ${keys.get(s.key)} 와 중복이에요`);
      } else {
        keys.set(s.key, where);
      }
      for (const field of ["sentence", "translation"]) {
        if (!nonEmpty(s[field])) errors.push(`${at}.${field} 가 비었어요`);
      }
      if (!Array.isArray(s.tracks)) {
        errors.push(`${at}.tracks 배열이 없어요`);
      } else {
        const bad = s.tracks.filter((t) => !(SENTENCE_SEED_TRACKS as readonly string[]).includes(String(t)));
        if (bad.length > 0) errors.push(`${at}.tracks 에 모르는 값: ${bad.join(", ")}`);
        if (new Set(s.tracks).size !== s.tracks.length) errors.push(`${at}.tracks 에 중복이 있어요`);
      }
    });
  }
  return errors;
}

function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export type SentenceSeedSql = { sql: string; sentenceCount: number; trackCount: number };

// 검증을 통과한 파일만 넘긴다. 같은 content_key 가 있으면 lang·level·문장·번역을 새 값으로 갱신한다.
export function buildSentenceSeedSql(
  files: readonly SentenceSeedFile[],
  sources: readonly string[],
): SentenceSeedSql {
  const sentences = files.flatMap((f) => f.sentences.map((s) => ({ ...s, lang: f.lang, level: f.level })));
  const tracks = sentences.flatMap((s) => s.tracks.map((t) => [s.key, t] as const));
  const lines: string[] = [
    "-- 자동 생성: scripts/gen-sentence-seed.mjs (직접 수정하지 말고 콘텐츠 JSON 을 고친 뒤 다시 생성)",
    `-- 원본: ${sources.join(", ")}`,
    `-- 문장 ${sentences.length}개, 트랙 연결 ${tracks.length}개. 멱등: 문장은 content_key 기준 갱신(upsert), 트랙은 추가만(제거는 별도 마이그레이션).`,
    "-- ssong_ 테이블에 대한 INSERT(…on conflict) 만 포함한다.",
    "",
  ];
  if (sentences.length > 0) {
    lines.push(
      "insert into public.ssong_sentences (content_key, lang, level, sentence, translation)",
      "values",
      sentences
        .map(
          (s) =>
            `  (${[s.key, s.lang].map(sqlText).join(", ")}, ${s.level}, ${[s.sentence, s.translation]
              .map(sqlText)
              .join(", ")})`,
        )
        .join(",\n"),
      "on conflict (content_key) do update",
      "  set lang = excluded.lang,",
      "      level = excluded.level,",
      "      sentence = excluded.sentence,",
      "      translation = excluded.translation;",
      "",
    );
  }
  if (tracks.length > 0) {
    lines.push(
      "insert into public.ssong_sentence_tracks (sentence_id, track)",
      "select s.id, t.track",
      "  from (values",
      tracks.map(([key, track]) => `    (${sqlText(key)}, ${sqlText(track)})`).join(",\n"),
      "  ) as t (content_key, track)",
      "  join public.ssong_sentences s on s.content_key = t.content_key",
      "on conflict (sentence_id, track) do nothing;",
      "",
    );
  }
  return { sql: lines.join("\n"), sentenceCount: sentences.length, trackCount: tracks.length };
}
