import { describe, expect, it } from "vitest";
import { PLACEMENT_BANKS } from "@content/placement";
import { validatePlacementBank } from "./questions";

describe("레벨 테스트 문항 파일", () => {
  it("영어 문항 풀이 있다", () => {
    expect(PLACEMENT_BANKS.en).toBeDefined();
  });

  for (const [lang, bank] of Object.entries(PLACEMENT_BANKS)) {
    it(`${lang}: 형식이 올바르다`, () => {
      expect(validatePlacementBank(bank)).toEqual([]);
      expect((bank as { lang: string }).lang).toBe(lang);
    });
  }
});
