import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { TASTE_SETS } from "@content/taste";
import { validateTasteSet } from "./content";

const ROOT = join(process.cwd(), "content", "taste");

// content/taste 아래 모든 .json → "en/daily/1" 형태의 키
function jsonKeys(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return jsonKeys(path);
    if (!name.endsWith(".json")) return [];
    return [
      relative(ROOT, path)
        .split(sep)
        .join("/")
        .replace(/\.json$/, ""),
    ];
  });
}

describe("맛보기 콘텐츠 파일", () => {
  const files = jsonKeys(ROOT).sort();
  const registered = Object.keys(TASTE_SETS).sort();

  it("모든 JSON 파일이 content/taste/index.ts 에 등록되어 있다", () => {
    expect(registered).toEqual(files);
  });

  for (const key of registered) {
    it(`${key}: 형식이 올바르다`, () => {
      expect(validateTasteSet(TASTE_SETS[key], key)).toEqual([]);
    });
  }
});
