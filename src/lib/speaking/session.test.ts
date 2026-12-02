import { describe, expect, it } from "vitest";
import {
  buildSpeakingPayload,
  capNotice,
  parseStartSpeaking,
  parseSubmitSpeaking,
  sttErrorGuide,
  type SpeakingAnswer,
} from "./session";

const ID1 = "11111111-0000-4000-8000-000000000001";
const ID2 = "22222222-0000-4000-8000-000000000002";
const ID3 = "33333333-0000-4000-8000-000000000003";

const startOk = {
  status: "ok",
  session_id: "s-1",
  resumed: false,
  lang: "en",
  level: 1,
  purpose: "travel",
  track: "travel",
  filled_from_daily: true,
  sentences: [
    { id: ID1, sentence: "Hello.", translation: "안녕." },
    { id: ID2, sentence: "Thank you.", translation: "고마워요." },
  ],
  pass_score: 70,
  daily_cap: 150,
  today_speaking_xp: 35,
};

describe("시작 응답 parseStartSpeaking", () => {
  it("ok", () => {
    const r = parseStartSpeaking(startOk);
    expect(r?.status).toBe("ok");
    if (r?.status !== "ok") return;
    expect(r.session.sentences).toHaveLength(2);
    expect(r.session.filledFromDaily).toBe(true);
    expect(r.session.todaySpeakingXp).toBe(35);
    expect(r.session.passScore).toBe(70);
  });

  it("상태만 있는 응답, no_content", () => {
    expect(parseStartSpeaking({ status: "no_settings" })).toEqual({ status: "no_settings" });
    expect(parseStartSpeaking({ status: "no_content", lang: "en", level: 2, purpose: "exam" })).toEqual({
      status: "no_content",
      lang: "en",
      level: 2,
      purpose: "exam",
    });
  });

  it("형식이 다르면 null", () => {
    expect(parseStartSpeaking(null)).toBeNull();
    expect(parseStartSpeaking({ status: "weird" })).toBeNull();
    expect(parseStartSpeaking({ ...startOk, sentences: [] })).toBeNull();
    expect(parseStartSpeaking({ ...startOk, sentences: [{ id: ID1, sentence: "", translation: "x" }] })).toBeNull();
    expect(parseStartSpeaking({ ...startOk, daily_cap: "150" })).toBeNull();
  });
});

describe("제출 데이터 buildSpeakingPayload", () => {
  const sentences = [
    { id: ID1, sentence: "a", translation: "a" },
    { id: ID2, sentence: "b", translation: "b" },
    { id: ID3, sentence: "c", translation: "c" },
  ];

  it("세션 순서대로, 기록 없는 문장은 말하지 않음(null)", () => {
    const answers = new Map<string, SpeakingAnswer>([
      [ID2, { sentenceId: ID2, mode: "self", selfPassed: true, attempts: 2 }],
      [ID1, { sentenceId: ID1, mode: "stt", transcript: "hello", attempts: 3 }],
    ]);
    expect(buildSpeakingPayload(sentences, answers)).toEqual([
      { sentence_id: ID1, mode: "stt", transcript: "hello", attempts: 3 },
      { sentence_id: ID2, mode: "self", self_passed: true, attempts: 2 },
      { sentence_id: ID3, mode: "stt", transcript: null, attempts: 0 },
    ]);
  });

  it("인식 텍스트 500자·시도 99회로 자른다", () => {
    const answers = new Map<string, SpeakingAnswer>([
      [ID1, { sentenceId: ID1, mode: "stt", transcript: "x".repeat(800), attempts: 250 }],
      [ID2, { sentenceId: ID2, mode: "self", selfPassed: false, attempts: -3 }],
    ]);
    const payload = buildSpeakingPayload(sentences, answers);
    const first = payload[0];
    expect(first?.mode === "stt" && first.transcript?.length).toBe(500);
    expect(first?.attempts).toBe(99);
    expect(payload[1]?.attempts).toBe(0);
  });
});

describe("제출 결과 parseSubmitSpeaking", () => {
  const ok = {
    status: "ok",
    session_id: "s-1",
    mode: "mixed",
    total: 2,
    passed: 1,
    results: [
      { sentence_id: ID1, sentence: "Hello.", translation: "안녕.", mode: "stt", score: 100, passed: true, attempts: 1 },
      { sentence_id: ID2, sentence: "Hi.", translation: "", mode: "self", score: null, passed: false, attempts: 2 },
    ],
    xp_sentence: 15,
    xp_bonus: 5,
    xp_total: 20,
    xp_full: 35,
    capped: true,
    daily_cap: 150,
    today_speaking_xp: 150,
  };

  it("ok / already_submitted", () => {
    const r = parseSubmitSpeaking(ok);
    expect(r?.status).toBe("ok");
    if (r?.status !== "ok") return;
    expect(r.results[1]?.score).toBeNull();
    expect(r.xp).toEqual({ sentence: 15, bonus: 5, total: 20, full: 35, capped: true });
    expect(parseSubmitSpeaking({ ...ok, status: "already_submitted" })?.status).toBe("already_submitted");
  });

  it("오류 상태", () => {
    expect(parseSubmitSpeaking({ status: "invalid_results" })).toEqual({ status: "invalid_results" });
    expect(parseSubmitSpeaking({ status: "not_found" })).toEqual({ status: "not_found" });
  });

  it("형식이 다르면 null (XP 합 불일치, 점수 범위)", () => {
    expect(parseSubmitSpeaking({ ...ok, xp_total: 21 })).toBeNull();
    expect(parseSubmitSpeaking({ ...ok, results: [{ ...ok.results[0], score: 101 }] })).toBeNull();
    expect(parseSubmitSpeaking({ ...ok, capped: "yes" })).toBeNull();
  });
});

describe("안내 문구", () => {
  it("권한 거부·네트워크는 자기 평가 권유, 무음은 다시 말하기", () => {
    expect(sttErrorGuide("not-allowed").switchToSelf).toBe(true);
    expect(sttErrorGuide("service-not-allowed").switchToSelf).toBe(true);
    expect(sttErrorGuide("network").switchToSelf).toBe(true);
    expect(sttErrorGuide("no-speech").switchToSelf).toBe(false);
    expect(sttErrorGuide("no-result").switchToSelf).toBe(false);
    expect(sttErrorGuide("뭔가-이상함").message.length).toBeGreaterThan(0);
  });

  it("상한 안내는 잘렸을 때만", () => {
    expect(capNotice({ sentence: 15, bonus: 20, total: 35, full: 35, capped: false }, 150)).toBeNull();
    expect(capNotice({ sentence: 10, bonus: 0, total: 10, full: 35, capped: true }, 150)).toContain("25 XP");
  });
});
