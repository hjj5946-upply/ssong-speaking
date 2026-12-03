// 실제 콘텐츠 파일이 집필 규칙을 지키는지 (npm run validate:content 와 같은 검사)
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MIN_SENTENCES_PER_LEVEL, MIN_WORDS_PER_LEVEL, validateContent } from "./validate";

const ROOT = process.cwd();

function load(kind: "words" | "sentences", lang: string) {
  const dir = join(ROOT, "content", kind, lang);
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => ({
      path: `content/${kind}/${lang}/${name}`,
      data: JSON.parse(readFileSync(join(dir, name), "utf8")),
    }));
}

describe("콘텐츠 파일 (영어)", () => {
  const words = load("words", "en");
  const sentences = load("sentences", "en");

  it("모든 규칙을 지킨다", () => {
    expect(validateContent(words, sentences)).toEqual([]);
  });

  it("레벨 0~5 파일이 다 있고 최소 개수를 넘는다", () => {
    expect(words).toHaveLength(6);
    expect(sentences).toHaveLength(6);
    for (const f of words) expect(f.data.words.length).toBeGreaterThanOrEqual(MIN_WORDS_PER_LEVEL);
    for (const f of sentences) expect(f.data.sentences.length).toBeGreaterThanOrEqual(MIN_SENTENCES_PER_LEVEL);
  });

  // 개수는 콘텐츠를 더할 때마다 늘어나므로 최소치로 본다 (M5-A 3차 투입 시점 값이 하한)
  it("Lv5 여행 트랙 단어·문장이 충분히 있다", () => {
    const lv5 = words[5]!.data.words as { tracks: string[] }[];
    expect(lv5.filter((w) => w.tracks.includes("travel")).length).toBeGreaterThanOrEqual(25);
    const lv5Sentences = sentences[5]!.data.sentences as { tracks: string[] }[];
    expect(lv5Sentences.filter((s) => s.tracks.includes("travel")).length).toBeGreaterThanOrEqual(14);
  });
});
