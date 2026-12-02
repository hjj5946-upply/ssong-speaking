import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildSentenceSeedSql, validateSentenceSeedFiles, type SentenceSeedFile } from "./sentenceSeed";

const file = (overrides: Partial<SentenceSeedFile> = {}): SentenceSeedFile => ({
  lang: "en",
  level: 1,
  sentences: [
    { key: "sen-en-1-01", sentence: "I'd like a coffee.", translation: "커피 한 잔 주세요.", tracks: ["daily", "travel"] },
    { key: "sen-en-1-02", sentence: "One ticket, please.", translation: "표 한 장 주세요.", tracks: [] },
  ],
  ...overrides,
});

describe("문장 시드 검증", () => {
  it("올바른 파일", () => {
    expect(validateSentenceSeedFiles([{ path: "content/sentences/en/1.json", data: file() }])).toEqual([]);
  });

  it("경로 불일치, dev 파일, 키 중복, 빈 문장, 모르는 트랙", () => {
    expect(validateSentenceSeedFiles([{ path: "content/sentences/en/2.json", data: file() }])).not.toEqual([]);
    expect(validateSentenceSeedFiles([{ path: "content/sentences/en/1.json", data: file({ dev: true }) }])).not.toEqual(
      [],
    );
    const dupe = [
      { path: "content/sentences/en/1.json", data: file() },
      { path: "content/sentences/en/2.json", data: file({ level: 2 }) },
    ];
    expect(validateSentenceSeedFiles(dupe).some((e) => e.includes("중복"))).toBe(true);
    const bad = file({
      sentences: [{ key: "Bad Key", sentence: " ", translation: "x", tracks: ["daily", "daily", "space"] }],
    });
    const errors = validateSentenceSeedFiles([{ path: "content/sentences/en/1.json", data: bad }]);
    expect(errors.some((e) => e.includes(".key"))).toBe(true);
    expect(errors.some((e) => e.includes(".sentence"))).toBe(true);
    expect(errors.some((e) => e.includes("모르는 값"))).toBe(true);
    expect(errors.some((e) => e.includes("tracks 에 중복"))).toBe(true);
  });

  it("실제 콘텐츠 파일(content/sentences)이 형식에 맞다", () => {
    const dir = join(__dirname, "..", "..", "..", "content", "sentences", "en");
    const inputs = readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => ({ path: `content/sentences/en/${f}`, data: JSON.parse(readFileSync(join(dir, f), "utf8")) }));
    expect(inputs).toHaveLength(6);
    expect(validateSentenceSeedFiles(inputs)).toEqual([]);
  });
});

describe("문장 시드 SQL", () => {
  it("작은따옴표 이스케이프, upsert, 트랙은 추가만", () => {
    const { sql, sentenceCount, trackCount } = buildSentenceSeedSql([file()], ["content/sentences/en/1.json"]);
    expect(sentenceCount).toBe(2);
    expect(trackCount).toBe(2);
    expect(sql).toContain("('sen-en-1-01', 'en', 1, 'I''d like a coffee.', '커피 한 잔 주세요.')");
    expect(sql).toContain("on conflict (content_key) do update");
    expect(sql).toContain("on conflict (sentence_id, track) do nothing;");
    expect(sql).not.toMatch(/\b(delete|drop|truncate|update public)\b/i);
  });
});
