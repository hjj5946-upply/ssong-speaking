import { describe, expect, it } from "vitest";
import { buildSeedSql, validateSeedFiles, type SeedFile } from "./wordSeed";

const file = (overrides: Partial<SeedFile> = {}): SeedFile => ({
  lang: "en",
  level: 1,
  words: [
    {
      key: "en-1-coffee",
      word: "coffee",
      meaning: "커피",
      example: "I'd like a coffee.",
      exampleTranslation: "커피 한 잔 주세요.",
      tracks: ["daily", "travel"],
    },
    {
      key: "en-1-ticket",
      word: "ticket",
      meaning: "표",
      example: "One ticket, please.",
      exampleTranslation: "표 한 장 주세요.",
      tracks: [],
    },
  ],
  ...overrides,
});

describe("단어 시드 검증", () => {
  it("올바른 파일", () => {
    expect(validateSeedFiles([{ path: "content/words/en/1.json", data: file() }])).toEqual([]);
  });

  it("경로와 내용 불일치, dev 파일, 키 중복·형식, 모르는 트랙", () => {
    expect(validateSeedFiles([{ path: "content/words/en/2.json", data: file() }])).not.toEqual([]);
    expect(validateSeedFiles([{ path: "content/words/en/1.json", data: file({ dev: true }) }])).not.toEqual([]);
    expect(
      validateSeedFiles([{ path: "content/words/en/1.json", data: file({ dev: true }) }], { allowDev: true }),
    ).toEqual([]);
    const dupe = [
      { path: "content/words/en/1.json", data: file() },
      { path: "content/words/en/2.json", data: file({ level: 2 }) },
    ];
    expect(validateSeedFiles(dupe).some((e) => e.includes("중복"))).toBe(true);
    const badKey = file();
    badKey.words[0]!.key = "Bad Key";
    expect(validateSeedFiles([{ path: "content/words/en/1.json", data: badKey }])).not.toEqual([]);
    const badTrack = file();
    badTrack.words[0]!.tracks = ["vocab"];
    expect(validateSeedFiles([{ path: "content/words/en/1.json", data: badTrack }])).not.toEqual([]);
  });
});

describe("단어 시드 SQL", () => {
  const { sql, wordCount, trackCount } = buildSeedSql([file()], ["content/words/en/1.json"]);

  it("건수", () => {
    expect(wordCount).toBe(2);
    expect(trackCount).toBe(2);
  });

  it("멱등: 단어는 content_key 기준 갱신, 트랙은 추가만, 작은따옴표 이스케이프", () => {
    expect(sql).toContain("on conflict (content_key) do update");
    for (const col of ["lang", "level", "word", "meaning_ko", "example", "example_ko"]) {
      expect(sql).toContain(`${col} = excluded.${col}`);
    }
    expect(sql).not.toContain("content_key = excluded");
    expect(sql).toContain("on conflict (word_id, track) do nothing;");
    expect(sql).toContain("'I''d like a coffee.'");
  });

  it("ssong_ 테이블 INSERT 외 문장이 없다", () => {
    const statements = sql
      .split("\n")
      .filter((l) => !l.startsWith("--") && /^\s*(insert|update|delete|drop|alter|truncate|create)\b/i.test(l));
    expect(statements.every((l) => /^insert into public\.ssong_/.test(l))).toBe(true);
  });
});
