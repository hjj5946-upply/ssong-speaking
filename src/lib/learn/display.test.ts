import { describe, expect, it } from "vitest";
import { filledFromDailyNotice, studySettingText } from "./display";

describe("학습 설정 표시", () => {
  it("레벨·목적을 기존 표기로 한 줄에", () => {
    expect(studySettingText(2, "travel")).toBe("Lv2 · 여행 회화");
    expect(studySettingText(0, "daily")).toBe("Lv0 · 일상 회화");
    expect(studySettingText(5, "vocab")).toBe("Lv5 · 단어 공부");
  });
});

describe("daily 로 채운 안내", () => {
  it("목적 이름은 칩과 같은 기존 표기", () => {
    expect(filledFromDailyNotice("travel")).toBe("여행 회화 단어가 아직 적어서 일상 회화 단어를 함께 넣었어요.");
    expect(filledFromDailyNotice("business")).toBe("비즈니스 단어가 아직 적어서 일상 회화 단어를 함께 넣었어요.");
    expect(filledFromDailyNotice("exam")).toBe("시험 대비 단어가 아직 적어서 일상 회화 단어를 함께 넣었어요.");
  });

  it("칩의 목적 표기와 어긋나지 않는다", () => {
    for (const purpose of ["travel", "business", "exam"] as const) {
      const chipPurpose = studySettingText(0, purpose).split(" · ")[1]!;
      expect(filledFromDailyNotice(purpose).startsWith(`${chipPurpose} 단어가`)).toBe(true);
    }
  });
});
