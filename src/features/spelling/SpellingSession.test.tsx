// 철자 쓰기 문항 화면 렌더 (react-dom/server 로 문자열 렌더. 새 의존성·DOM 없음, 스냅샷 아님)
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StartedSpelling } from "@/lib/spelling/session";
import { SpellingRunner } from "./SpellingSession";

const session = (level: StartedSpelling["level"], over: Partial<StartedSpelling> = {}): StartedSpelling => ({
  sessionId: "s1",
  resumed: false,
  filledFromDaily: false,
  lang: "en",
  level,
  purpose: "daily",
  dailyCap: 300,
  todayXp: 0,
  items: [
    { ord: 1, meaning: "사과", length: 5, answer: null },
    { ord: 2, meaning: "고양이", length: 3, answer: null },
  ],
  ...over,
});

const html = (s: StartedSpelling) => renderToStaticMarkup(<SpellingRunner session={s} onAgain={() => {}} />);

describe("철자 쓰기 문항 화면", () => {
  it("뜻과 정답 글자 수만큼의 밑줄 칸, 큰 입력칸(자동완성·자동 대문자·자동 교정·맞춤법 검사 끔), 영어 키보드 안내", () => {
    const markup = html(session(2));
    expect(markup).toContain("사과");
    expect(markup.match(/class="spelling-slot"/g)).toHaveLength(5);
    expect(markup).toContain("0 / 5글자");
    // HTML 속성 이름은 대소문자를 가리지 않는다(문자열 렌더는 autoComplete 처럼 낙타 표기로 나온다)
    const input = markup.match(/<input[^>]*>/)![0];
    for (const attr of [/autocomplete="off"/i, /autocorrect="off"/i, /autocapitalize="none"/i, /spellcheck="false"/i, /lang="en"/]) {
      expect(input).toMatch(attr);
    }
    expect(markup).toContain("영어 키보드로 입력하고 Enter");
    // Enter 제출: 입력칸이 form 안에 있고 [확인]이 그 form 의 submit 버튼이다(빈 입력이면 비활성)
    expect(markup).toMatch(/<form id="spelling-form"/);
    expect(markup).toMatch(/<button type="submit" form="spelling-form"[^>]*disabled=""/);
    expect(markup).not.toContain("입문");
    expect(markup).not.toContain("처음엔 어려워도 괜찮아요");
  });

  it("Lv0 사용자에게는 친절한 안내 문구", () => {
    expect(html(session(0))).toContain("처음엔 어려워도 괜찮아요");
  });

  it("이어하기: 첫 미응답 문항부터, 상한에 닿았으면 안내", () => {
    const markup = html(
      session(1, {
        resumed: true,
        todayXp: 300,
        items: [
          { ord: 1, meaning: "사과", length: 5, answer: { correct: true, word: "apple" } },
          { ord: 2, meaning: "고양이", length: 3, answer: null },
        ],
      }),
    );
    expect(markup).toContain("고양이");
    expect(markup).toContain("2 / 2");
    expect(markup).toContain("앞에서 푼 1단어");
    expect(markup).toContain("상한(300 XP)");
  });
});
