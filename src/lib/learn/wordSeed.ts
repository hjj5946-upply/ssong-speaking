// 단어 시드: content/words/{lang}/{level}.json → 멱등 SQL.
// 단어는 content_key 기준 upsert(내용 갱신), 트랙은 추가만(제거는 별도 마이그레이션, R-21).
// scripts/gen-word-seed.mjs 가 Node 의 타입 제거 실행으로 이 파일을 직접 불러오므로
// 경로 별칭(@/…) import 와 enum 같은 실행 코드가 있는 TS 문법을 쓰지 않는다.

export const SEED_LANGS = ["en", "ja", "ko"] as const;
export const SEED_TRACKS = ["daily", "travel", "business", "exam"] as const;
const KEY_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

export type SeedWord = {
  key: string;
  word: string;
  meaning: string;
  example: string;
  exampleTranslation: string;
  tracks: string[];
};

export type SeedFile = {
  dev?: boolean;
  lang: string;
  level: number;
  words: SeedWord[];
};

export type SeedInput = { path: string; data: unknown };

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

// 파일 경로(…/{lang}/{level}.json)에서 기대값을 읽는다
function expectedFromPath(path: string): { lang: string; level: number } | null {
  const match = /([a-z]{2})[\\/](\d)\.json$/.exec(path);
  return match ? { lang: match[1] as string, level: Number(match[2]) } : null;
}

export function validateSeedFiles(inputs: readonly SeedInput[], options: { allowDev?: boolean } = {}): string[] {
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
    if (!expected) errors.push(`${where}: 경로는 content/words/{lang}/{level}.json 이어야 해요`);
    if (!(SEED_LANGS as readonly string[]).includes(String(file.lang))) errors.push(`${where}: lang 값이 올바르지 않아요`);
    if (!Number.isInteger(file.level) || (file.level as number) < 0 || (file.level as number) > 5) {
      errors.push(`${where}: level 은 0~5 정수여야 해요`);
    }
    if (expected && (file.lang !== expected.lang || file.level !== expected.level)) {
      errors.push(`${where}: 파일 위치와 내용(lang/level)이 달라요`);
    }
    if (file.dev === true && !options.allowDev) errors.push(`${where}: dev:true 파일은 시드로 만들 수 없어요`);
    if (!Array.isArray(file.words) || file.words.length === 0) {
      errors.push(`${where}: words 배열이 비었어요`);
      continue;
    }
    file.words.forEach((item: unknown, index) => {
      const w = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
      const at = `${where} words[${index}]`;
      if (!nonEmpty(w.key) || !KEY_PATTERN.test(w.key)) {
        errors.push(`${at}.key 는 영문 소문자·숫자·.-_ 로 써야 해요`);
      } else if (keys.has(w.key)) {
        errors.push(`${at}.key(${w.key}) 가 ${keys.get(w.key)} 와 중복이에요`);
      } else {
        keys.set(w.key, where);
      }
      for (const field of ["word", "meaning", "example", "exampleTranslation"]) {
        if (!nonEmpty(w[field])) errors.push(`${at}.${field} 가 비었어요`);
      }
      if (!Array.isArray(w.tracks)) {
        errors.push(`${at}.tracks 배열이 없어요`);
      } else {
        const bad = w.tracks.filter((t) => !(SEED_TRACKS as readonly string[]).includes(String(t)));
        if (bad.length > 0) errors.push(`${at}.tracks 에 모르는 값: ${bad.join(", ")}`);
        if (new Set(w.tracks).size !== w.tracks.length) errors.push(`${at}.tracks 에 중복이 있어요`);
      }
    });
  }
  return errors;
}

function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export type SeedSql = { sql: string; wordCount: number; trackCount: number };

// 검증을 통과한 파일만 넘긴다. 같은 content_key 가 있으면 lang·level·word·뜻·예문을 새 값으로 갱신한다.
export function buildSeedSql(files: readonly SeedFile[], sources: readonly string[]): SeedSql {
  const words = files.flatMap((f) => f.words.map((w) => ({ ...w, lang: f.lang, level: f.level })));
  const tracks = words.flatMap((w) => w.tracks.map((t) => [w.key, t] as const));
  const lines: string[] = [
    "-- 자동 생성: scripts/gen-word-seed.mjs (직접 수정하지 말고 콘텐츠 JSON 을 고친 뒤 다시 생성)",
    `-- 원본: ${sources.join(", ")}`,
    `-- 단어 ${words.length}개, 트랙 연결 ${tracks.length}개. 멱등: 단어는 content_key 기준 갱신(upsert), 트랙은 추가만(제거는 별도 마이그레이션).`,
    "-- ssong_ 테이블에 대한 INSERT(…on conflict) 만 포함한다.",
    "",
  ];
  if (words.length > 0) {
    lines.push(
      "insert into public.ssong_words (content_key, lang, level, word, meaning_ko, example, example_ko)",
      "values",
      words
        .map(
          (w) =>
            `  (${[w.key, w.lang].map(sqlText).join(", ")}, ${w.level}, ${[
              w.word,
              w.meaning,
              w.example,
              w.exampleTranslation,
            ]
              .map(sqlText)
              .join(", ")})`,
        )
        .join(",\n"),
      "on conflict (content_key) do update",
      "  set lang = excluded.lang,",
      "      level = excluded.level,",
      "      word = excluded.word,",
      "      meaning_ko = excluded.meaning_ko,",
      "      example = excluded.example,",
      "      example_ko = excluded.example_ko;",
      "",
    );
  }
  if (tracks.length > 0) {
    lines.push(
      "insert into public.ssong_word_tracks (word_id, track)",
      "select w.id, t.track",
      "  from (values",
      tracks.map(([key, track]) => `    (${sqlText(key)}, ${sqlText(track)})`).join(",\n"),
      "  ) as t (content_key, track)",
      "  join public.ssong_words w on w.content_key = t.content_key",
      "on conflict (word_id, track) do nothing;",
      "",
    );
  }
  return { sql: lines.join("\n"), wordCount: words.length, trackCount: tracks.length };
}
