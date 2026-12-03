// M4 말하기 연습 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음)
// Supabase 흉내는 review.db.test.ts 와 같다. 말하기(SP) 직전까지 적용 → 기존 단어 학습 기록을 만들고 → SP + 문장 시드 적용.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import vectors from "../../src/lib/speaking/scoreVectors.json";

const MIG_DIR = join(__dirname, "..", "migrations");
const SP = "20261210000000_ssong_speaking.sql";
const SEED = "20261211000000_ssong_sentences_seed.sql";

// 시드 기대값은 콘텐츠 파일에서 계산한다 (콘텐츠를 더해도 숫자를 손으로 고치지 않게)
const CONTENT_DIR = join(__dirname, "..", "..", "content", "sentences", "en");
const CONTENT = readdirSync(CONTENT_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(CONTENT_DIR, f), "utf8")) as { level: number; sentences: { tracks: string[] }[] });
const EXPECTED_SENTENCES = CONTENT.reduce((n, f) => n + f.sentences.length, 0);
const EXPECTED_TRACKS = CONTENT.reduce((n, f) => n + f.sentences.reduce((m, s) => m + s.tracks.length, 0), 0);
const EXPECTED_PER_LEVEL = CONTENT.map((f) => f.sentences.length);

// A: 기본 흐름(daily Lv0), B: 다른 사용자, T: 트랙 문장 있음(business Lv5), F: 트랙 문장 0개(business Lv1), P: 미시도 우선(daily Lv1), V: vocab,
// C: 상한, Y: 어제 XP, J: 콘텐츠 없음(ja), N: 설정 없음, R: 랭킹·대시보드·출석, W: 기존 단어 학습 기록
const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  T: "12121212-0000-4000-8000-000000000003",
  P: "13131313-0000-4000-8000-000000000004",
  V: "14141414-0000-4000-8000-000000000005",
  C: "cccccccc-0000-4000-8000-000000000006",
  Y: "15151515-0000-4000-8000-000000000007",
  J: "16161616-0000-4000-8000-000000000008",
  N: "17171717-0000-4000-8000-000000000009",
  R: "18181818-0000-4000-8000-000000000010",
  W: "19191919-0000-4000-8000-000000000011",
  F: "1a1a1a1a-0000-4000-8000-000000000012",
} as const;

const SETTINGS: Partial<Record<keyof typeof U, [string, string, number]>> = {
  A: ["en", "daily", 0],
  B: ["en", "daily", 0],
  T: ["en", "business", 5],
  P: ["en", "daily", 1],
  V: ["en", "vocab", 3],
  C: ["en", "daily", 2],
  Y: ["en", "daily", 2],
  J: ["ja", "daily", 0],
  R: ["en", "business", 2],
  W: ["en", "daily", 0],
  F: ["en", "business", 1],
};

const db = new PGlite();
const sql = (file: string) => readFileSync(join(MIG_DIR, file), "utf8");
const rows = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
const one = async (q: string, p: unknown[] = []) => (await rows(q, p))[0];
const count = async (q: string, p: unknown[] = []) => Number((await one(q, p)).c);

async function as(uid: string | null, q: string, p: unknown[] = [], role = "authenticated") {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? ""]);
  try {
    return (await db.query<any>(q, p)).rows;
  } finally {
    await db.exec("reset role");
  }
}
const rpc = async (uid: string | null, q: string, p: unknown[] = []) => (await as(uid, q, p))[0].r;
const start = (uid: string | null) => rpc(uid, "select public.ssong_start_speaking() r");
const submit = (uid: string | null, sid: string, results: unknown) =>
  rpc(uid, "select public.ssong_submit_speaking($1, $2::jsonb) r", [sid, JSON.stringify(results)]);
const score = async (target: string, spoken: string) =>
  Number((await one("select public.ssong_speaking_score($1, $2) s", [target, spoken])).s);
const award = async (used: number, sentence: number, bonus: number, cap = 300) =>
  one("select * from public.ssong_speaking_award($1, $2, $3, $4)", [used, sentence, bonus, cap]);
const speakingXpRows = (uid: string) =>
  rows(
    "select kind, xp from public.ssong_xp_events where user_id=$1 and kind in ('speaking','speaking_bonus') order by created_at, kind",
    [uid],
  );

type Sentence = { id: string; sentence: string; translation: string };
/** 문장마다 모드를 정해 제출 데이터를 만든다: pass(정확히 말함) / fail(다른 말) / silent(말 안 함) / selfY / selfN */
type Plan = "pass" | "fail" | "silent" | "selfY" | "selfN";
const payload = (sentences: Sentence[], plans: Plan[]) =>
  sentences.map((s, i) => {
    const plan = plans[i] ?? "pass";
    if (plan === "selfY") return { sentence_id: s.id, mode: "self", self_passed: true, attempts: 1 };
    if (plan === "selfN") return { sentence_id: s.id, mode: "self", self_passed: false, attempts: 2 };
    const transcript = plan === "pass" ? s.sentence.toUpperCase() : plan === "fail" ? "banana pancake" : null;
    return { sentence_id: s.id, mode: "stt", transcript, attempts: plan === "silent" ? 0 : 1 };
  });

/** 오늘 이미 받은 말하기 XP 를 직접 넣는다 (제출된 빈 말하기 세션 + XP 기록, 슈퍼유저) */
async function addSpeakingXp(uid: string, at: string, xp: number) {
  const sid = (
    await one(
      "insert into public.ssong_speaking_sessions (user_id, lang, level, purpose, track, items, status, created_at, submitted_at) values ($1,'en',0,'daily','daily','[]','submitted',$2::timestamptz,$2::timestamptz) returning id",
      [uid, at],
    )
  ).id;
  await db.query(
    "insert into public.ssong_xp_events (user_id, speaking_session_id, kind, xp, created_at) values ($1,$2,'speaking',$3,$4::timestamptz)",
    [uid, sid, xp, at],
  );
}

let xpBefore: any[] = [];

beforeAll(async () => {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `);
  const files = readdirSync(MIG_DIR).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files.filter((f) => f < SP)) await db.exec(sql(f));

  for (const [k, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id) values ($1)", [id]);
    await db.query("insert into public.ssong_profiles (user_id, nickname) values ($1, $2)", [id, `user${k}`]);
    const s = SETTINGS[k as keyof typeof U];
    if (s) {
      await db.query(
        "insert into public.ssong_user_settings (user_id, lang, purpose, level, updated_at) values ($1,$2,$3,$4, now() - interval '1 day')",
        [id, ...s],
      );
    }
  }

  // W: 말하기 이전의 단어 학습 기록(정답 XP·세트 보너스) → 마이그레이션 뒤에도 그대로인지 확인
  const w = await rpc(U.W, "select public.ssong_start_session(10) r");
  const quiz = (await one("select quiz from public.ssong_study_sessions where id=$1", [w.session_id])).quiz as any[];
  await rpc(U.W, "select public.ssong_submit_answers($1, $2::jsonb) r", [
    w.session_id,
    JSON.stringify(quiz.map((q) => ({ word_id: q.word_id, choice: q.answer }))),
  ]);
  xpBefore = await rows("select id, user_id, session_id, kind, xp, created_at from public.ssong_xp_events order by id");

  await db.exec(sql(SP));
  await db.exec(sql(SEED));
  // 남은 마이그레이션(있다면)도 순서대로
  for (const f of files.filter((f) => f > SEED)) await db.exec(sql(f));
}, 120_000);

describe("채점 ssong_speaking_score", () => {
  it.each(vectors.cases)("공용 벡터: $note", async ({ target, spoken, score: expected, passed }) => {
    const got = await score(target, spoken);
    expect(got).toBe(expected);
    expect(got >= 70).toBe(passed);
  });

  it("정규화 ssong_speaking_words: 대소문자, 구두점, 아포스트로피, 숫자 0~20", async () => {
    const r = await one("select public.ssong_speaking_words($1) w", ["Don't GO! 2 dogs, 21 cats & 05 birds."]);
    expect(r.w).toEqual(["dont", "go", "two", "dogs", "21", "cats", "five", "birds"]);
    expect((await one("select public.ssong_speaking_words($1) w", [""])).w).toEqual([]);
    expect((await one("select public.ssong_speaking_words(null) w")).w).toEqual([]);
  });

  it("70 경계와 빈 입력", async () => {
    expect(await score("a b c d e f g h i j", "a b c d e f g x y z")).toBe(70);
    expect(await score("a b c d e f g h i j k l m", "a b c d e f g h i x y z w")).toBe(69);
    expect(await score("hello", "")).toBe(0);
    expect(await score("", "")).toBe(0);
    expect(await score("Hello there.", "hello there")).toBe(100);
  });

  it("규칙 값: 통과 70, 15 / 5 / 20, 하루 300, 세트 10", async () => {
    expect(await one("select * from public.ssong_speaking_rules()")).toEqual({
      pass_score: 70,
      stt_xp: 15,
      self_xp: 5,
      bonus_xp: 20,
      daily_cap: 300,
      set_size: 10,
    });
  });
});

describe("문장 시드", () => {
  it("콘텐츠 파일과 같은 수의 문장·트랙 연결이 들어간다 (레벨별 개수까지)", async () => {
    expect(await count("select count(*) c from public.ssong_sentences")).toBe(EXPECTED_SENTENCES);
    expect(await count("select count(*) c from public.ssong_sentence_tracks")).toBe(EXPECTED_TRACKS);
    const perLevel = await rows("select level, count(*)::int c from public.ssong_sentences group by level order by level");
    expect(perLevel.map((r) => r.c)).toEqual(EXPECTED_PER_LEVEL);
  });

  it("다시 실행해도 늘지 않는다(멱등), id 그대로", async () => {
    const before = await rows("select id, content_key from public.ssong_sentences order by content_key");
    await db.exec(sql(SEED));
    expect(await count("select count(*) c from public.ssong_sentences")).toBe(EXPECTED_SENTENCES);
    expect(await count("select count(*) c from public.ssong_sentence_tracks")).toBe(EXPECTED_TRACKS);
    expect(await rows("select id, content_key from public.ssong_sentences order by content_key")).toEqual(before);
  });
});

describe("말하기 시작 ssong_start_speaking", () => {
  it("설정 레벨·목적 트랙에서 10문장, 이어하기", async () => {
    const r = await start(U.A);
    expect(r.status).toBe("ok");
    expect(r.resumed).toBe(false);
    expect(r.filled_from_daily).toBe(false);
    expect(r.sentences).toHaveLength(10);
    expect(r.pass_score).toBe(70);
    expect(r.daily_cap).toBe(300);
    expect(r.today_speaking_xp).toBe(0);
    const ids = r.sentences.map((s: any) => s.id);
    expect(new Set(ids).size).toBe(10);
    expect(
      await count(
        "select count(*) c from public.ssong_sentences s where s.id = any($1::uuid[]) and s.level = 0 and exists (select 1 from public.ssong_sentence_tracks t where t.sentence_id = s.id and t.track = 'daily')",
        [ids],
      ),
    ).toBe(10);
    // 새로고침: 같은 세션
    const again = await start(U.A);
    expect(again.resumed).toBe(true);
    expect(again.session_id).toBe(r.session_id);
    expect(again.sentences).toEqual(r.sentences);
  });

  // 트랙 문장 수는 콘텐츠를 더하면 늘어나므로 실제 개수로 기대값을 정한다
  // (트랙이 한 세트(10개)를 못 채우면 같은 레벨 daily 로 채우고 filled_from_daily 가 참)
  it("트랙 문장 수에 따라 같은 레벨 daily 로 채운다 (business Lv5)", async () => {
    const r = await start(U.T);
    expect(r.status).toBe("ok");
    expect(r.sentences).toHaveLength(10);
    const business = await rows(
      "select s.id from public.ssong_sentences s join public.ssong_sentence_tracks t on t.sentence_id = s.id where s.level = 5 and t.track = 'business'",
    );
    const n = business.length;
    expect(n).toBeGreaterThan(0);
    const fromTrack = Math.min(n, 10);
    expect(r.filled_from_daily).toBe(n < 10);
    const ids = r.sentences.map((s: any) => s.id);
    const businessIds = new Set(business.map((t) => t.id));
    // 트랙 문장이 먼저. 모자라면 트랙 문장 전부가 들어간다
    expect(ids.slice(0, fromTrack).every((id: string) => businessIds.has(id))).toBe(true);
    if (n < 10) expect(new Set(ids.slice(0, n))).toEqual(businessIds);
    expect(
      await count(
        "select count(*) c from public.ssong_sentences s where s.id = any($1::uuid[]) and s.level = 5 and exists (select 1 from public.ssong_sentence_tracks t where t.sentence_id = s.id and t.track = 'daily')",
        [ids.slice(fromTrack)],
      ),
    ).toBe(10 - fromTrack);
  });


  // 트랙에 문장이 아예 없는 조합(business Lv1)에서는 한 세트 전부를 같은 레벨 daily 로 채운다
  it("트랙 문장이 없으면 전부 같은 레벨 daily 로 채운다 (business Lv1 = 0개)", async () => {
    const level = 1;
    const file = CONTENT.find((f) => f.level === level)!;
    const inTrack = file.sentences.filter((s) => s.tracks.includes("business")).length;
    const inDaily = file.sentences.filter((s) => s.tracks.includes("daily")).length;
    expect(inTrack).toBe(0); // 콘텐츠가 바뀌어 트랙 문장이 생기면 이 테스트를 다시 세워야 한다
    expect(inDaily).toBeGreaterThanOrEqual(10);
    expect(
      await count(
        "select count(*) c from public.ssong_sentences s join public.ssong_sentence_tracks t on t.sentence_id = s.id where s.level = $1 and t.track = 'business'",
        [level],
      ),
    ).toBe(inTrack);

    const r = await start(U.F);
    expect(r.status).toBe("ok");
    expect(r.sentences).toHaveLength(10);
    expect(r.filled_from_daily).toBe(true);
    const ids = r.sentences.map((s: any) => s.id);
    // 전부 같은 레벨의 daily 문장이다
    expect(
      await count(
        "select count(*) c from public.ssong_sentences s where s.id = any($1::uuid[]) and s.level = $2 and exists (select 1 from public.ssong_sentence_tracks t where t.sentence_id = s.id and t.track = 'daily')",
        [ids, level],
      ),
    ).toBe(10);
  });

  it("아직 시도하지 않은 문장을 먼저 (daily Lv1 40개 → 4세트가 서로 겹치지 않음)", async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 4; i += 1) {
      const r = await start(U.P);
      expect(r.resumed).toBe(false);
      for (const s of r.sentences) {
        expect(seen.has(s.id)).toBe(false);
        seen.add(s.id);
      }
      expect((await submit(U.P, r.session_id, payload(r.sentences, []))).status).toBe("ok");
    }
    expect(seen.size).toBe(40);
    // 다 시도한 뒤에도 세트는 만들어진다
    const fifth = await start(U.P);
    expect(fifth.sentences).toHaveLength(10);
  });

  it("vocab 은 트랙 필터 없이 레벨 전체", async () => {
    const r = await start(U.V);
    expect(r.status).toBe("ok");
    expect(r.track).toBeNull();
    expect(r.filled_from_daily).toBe(false);
    const ids = r.sentences.map((s: any) => s.id);
    expect(await count("select count(*) c from public.ssong_sentences where id = any($1::uuid[]) and level = 3", [ids])).toBe(10);
  });

  it("콘텐츠 없음·설정 없음·비로그인", async () => {
    expect(await start(U.J)).toEqual({ status: "no_content", lang: "ja", level: 0, purpose: "daily" });
    expect(await start(U.N)).toEqual({ status: "no_settings" });
    expect(await start(null)).toEqual({ status: "not_authenticated" });
  });
});

describe("말하기 제출 ssong_submit_speaking", () => {
  let aSession = "";
  let aSentences: Sentence[] = [];
  const MARK = "zebra-marker-transcript";

  it("서버 채점·XP 15/5/20, 인식 텍스트는 저장하지 않는다", async () => {
    const r = await start(U.A);
    aSession = r.session_id;
    aSentences = r.sentences;
    const results = payload(aSentences, ["pass", "pass", "pass", "fail", "silent", "selfY", "selfY", "selfY", "selfN", "selfN"]);
    (results[3] as any).transcript = MARK;
    const res = await submit(U.A, aSession, results);
    expect(res.status).toBe("ok");
    expect(res.total).toBe(10);
    expect(res.passed).toBe(6);
    expect(res.xp_sentence).toBe(3 * 15 + 3 * 5);
    expect(res.xp_bonus).toBe(20);
    expect(res.xp_total).toBe(80);
    expect(res.xp_full).toBe(80);
    expect(res.capped).toBe(false);
    expect(res.today_speaking_xp).toBe(80);
    expect(res.results.map((x: any) => x.score)).toEqual([100, 100, 100, 0, 0, null, null, null, null, null]);
    expect(res.results.map((x: any) => x.passed)).toEqual([true, true, true, false, false, true, true, true, false, false]);
    expect(res.results[0].sentence).toBe(aSentences[0]?.sentence);

    const session = await one("select status, mode, submitted_at from public.ssong_speaking_sessions where id=$1", [aSession]);
    expect(session.status).toBe("submitted");
    expect(session.mode).toBe("mixed");
    expect(session.submitted_at).not.toBeNull();

    // transcript 저장 안 함: 열도 없고 값도 어디에도 없다
    const cols = await rows(
      "select table_name, column_name from information_schema.columns where table_name like 'ssong_speaking%' or table_name = 'ssong_xp_events'",
    );
    expect(cols.some((c) => /transcript|spoken|text/.test(c.column_name))).toBe(false);
    expect(await count("select count(*) c from public.ssong_speaking_results r where r::text like $1", [`%${MARK}%`])).toBe(0);
    expect(await count("select count(*) c from public.ssong_speaking_sessions s where s::text like $1", [`%${MARK}%`])).toBe(0);
    expect(await count("select count(*) c from public.ssong_xp_events e where e::text like $1", [`%${MARK}%`])).toBe(0);

    expect(await speakingXpRows(U.A)).toEqual([
      { kind: "speaking", xp: 60 },
      { kind: "speaking_bonus", xp: 20 },
    ]);
  });

  it("같은 세션 재제출은 멱등: 저장된 결과 그대로, XP 중복 없음", async () => {
    const res = await submit(U.A, aSession, payload(aSentences, Array(10).fill("pass")));
    expect(res.status).toBe("already_submitted");
    expect(res.passed).toBe(6);
    expect(res.xp_total).toBe(80);
    expect(await speakingXpRows(U.A)).toHaveLength(2);
    expect(await count("select count(*) c from public.ssong_speaking_results where session_id=$1", [aSession])).toBe(10);
  });

  it("다른 사람의 세션은 제출할 수 없다 (not_found), 테이블 직접 접근 차단", async () => {
    const b = await start(U.B);
    expect(await submit(U.A, b.session_id, payload(b.sentences, []))).toEqual({ status: "not_found" });
    expect(await count("select count(*) c from public.ssong_speaking_results where session_id=$1", [b.session_id])).toBe(0);

    // 세션·문장·트랙 테이블: 권한 없음
    for (const t of ["ssong_speaking_sessions", "ssong_sentences", "ssong_sentence_tracks"]) {
      await expect(as(U.A, `select * from public.${t}`), t).rejects.toThrow(/permission denied/);
    }
    // 결과: 본인 행만
    const own = await as(U.A, "select user_id from public.ssong_speaking_results");
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((r) => r.user_id === U.A)).toBe(true);
    expect(await as(U.B, "select * from public.ssong_speaking_results")).toHaveLength(0);
    // 쓰기 권한 없음
    await expect(
      as(U.A, "update public.ssong_speaking_results set passed = true where user_id = $1", [U.A]),
    ).rejects.toThrow(/permission denied/);
    // 비로그인(anon)은 RPC 실행 불가
    await expect(as(null, "select public.ssong_start_speaking()", [], "anon")).rejects.toThrow(/permission denied/);
    await expect(as(null, "select public.ssong_submit_speaking(null, null)", [], "anon")).rejects.toThrow(
      /permission denied/,
    );
    // 비로그인 상태
    expect(await submit(null, b.session_id, [])).toEqual({ status: "not_authenticated" });
  });

  it("형식이 다른 제출은 invalid_results 이고 아무것도 저장하지 않는다", async () => {
    const r = await start(U.B);
    const good = payload(r.sentences, []);
    const bad: unknown[] = [
      null,
      { not: "array" },
      good.slice(0, 9),
      [...good.slice(0, 9), good[0]],
      [...good.slice(0, 9), { ...good[9], sentence_id: "00000000-0000-4000-8000-000000000000" }],
      good.map((g, i) => (i === 0 ? { ...g, mode: "voice" } : g)),
      good.map((g, i) => (i === 0 ? { ...g, transcript: "x".repeat(501) } : g)),
      good.map((g, i) => (i === 0 ? { ...g, transcript: 42 } : g)),
      good.map((g, i) => (i === 0 ? { sentence_id: g.sentence_id, mode: "self", attempts: 1 } : g)),
      good.map((g, i) => (i === 0 ? { ...g, attempts: 100 } : g)),
      good.map((g, i) => (i === 0 ? { ...g, attempts: -1 } : g)),
      good.map((g, i) => (i === 0 ? { ...g, attempts: 1.5 } : g)),
      good.map((g, i) => (i === 0 ? { ...g, sentence_id: "not-a-uuid" } : g)),
    ];
    for (const [i, results] of bad.entries()) {
      expect((await submit(U.B, r.session_id, results)).status, `case ${i}`).toBe("invalid_results");
    }
    expect(await count("select count(*) c from public.ssong_speaking_results where session_id=$1", [r.session_id])).toBe(0);
    expect((await one("select status from public.ssong_speaking_sessions where id=$1", [r.session_id])).status).toBe("started");
    // 500자 정확히는 허용, 그 뒤 정상 제출
    const ok = good.map((g, i) => (i === 0 ? { ...g, transcript: "x".repeat(500) } : g));
    const res = await submit(U.B, r.session_id, ok);
    expect(res.status).toBe("ok");
    expect(res.passed).toBe(9);
  });

  it("모드: 모두 음성 인식이면 stt, 모두 자기 평가면 self", async () => {
    const s1 = await start(U.B);
    await submit(U.B, s1.session_id, payload(s1.sentences, Array(10).fill("fail")));
    const s2 = await start(U.B);
    await submit(U.B, s2.session_id, payload(s2.sentences, Array(10).fill("selfN")));
    const modes = await rows("select id, mode from public.ssong_speaking_sessions where id in ($1, $2)", [
      s1.session_id,
      s2.session_id,
    ]);
    expect(Object.fromEntries(modes.map((m) => [m.id, m.mode]))).toEqual({ [s1.session_id]: "stt", [s2.session_id]: "self" });
  });
});

describe("하루 말하기 XP 상한 300 (KST)", () => {
  it("상한 계산 ssong_speaking_award: 보너스 먼저, 그다음 문장 XP, 초과분만 자른다", async () => {
    expect(await award(0, 60, 20)).toEqual({ sentence_xp: 60, bonus_xp: 20 });
    expect(await award(0, 150, 20)).toEqual({ sentence_xp: 150, bonus_xp: 20 }); // 만점 세트 전부
    expect(await award(130, 150, 20)).toEqual({ sentence_xp: 150, bonus_xp: 20 }); // 정확히 300
    expect(await award(131, 150, 20)).toEqual({ sentence_xp: 149, bonus_xp: 20 }); // 1 초과 → 문장 XP 에서 1 절단
    expect(await award(140, 150, 20)).toEqual({ sentence_xp: 140, bonus_xp: 20 });
    expect(await award(270, 60, 20)).toEqual({ sentence_xp: 10, bonus_xp: 20 });
    expect(await award(280, 60, 20)).toEqual({ sentence_xp: 0, bonus_xp: 20 }); // 남은 20 은 보너스가 먼저
    expect(await award(290, 60, 20)).toEqual({ sentence_xp: 0, bonus_xp: 10 });
    expect(await award(299, 0, 20)).toEqual({ sentence_xp: 0, bonus_xp: 1 });
    expect(await award(300, 60, 20)).toEqual({ sentence_xp: 0, bonus_xp: 0 });
    expect(await award(500, 60, 20)).toEqual({ sentence_xp: 0, bonus_xp: 0 });
  });

  it("오늘 140 받은 상태에서 전부 통과(170) → 보너스 20 + 문장 140, capped", async () => {
    await addSpeakingXp(U.C, new Date().toISOString(), 140);
    const r = await start(U.C);
    expect(r.today_speaking_xp).toBe(140);
    const res = await submit(U.C, r.session_id, payload(r.sentences, Array(10).fill("pass")));
    expect(res.status).toBe("ok");
    expect(res.xp_bonus).toBe(20);
    expect(res.xp_sentence).toBe(140);
    expect(res.xp_total).toBe(160);
    expect(res.xp_full).toBe(170);
    expect(res.capped).toBe(true);
    expect(res.today_speaking_xp).toBe(300);
    expect(await speakingXpRows(U.C)).toEqual([
      { kind: "speaking", xp: 140 }, // addSpeakingXp 로 넣은 값
      { kind: "speaking", xp: 140 },
      { kind: "speaking_bonus", xp: 20 },
    ]);
    // 재제출해도 같은 값
    const again = await submit(U.C, r.session_id, []);
    expect(again.status).toBe("already_submitted");
    expect(again.xp_total).toBe(160);
    expect(again.capped).toBe(true);
  });

  it("상한에 닿은 뒤 제출: XP 0, 기록 행 없음, 결과는 저장", async () => {
    const before = (await speakingXpRows(U.C)).length;
    const r = await start(U.C);
    const res = await submit(U.C, r.session_id, payload(r.sentences, Array(10).fill("selfY")));
    expect(res.status).toBe("ok");
    expect(res.passed).toBe(10);
    expect(res.xp_total).toBe(0);
    expect(res.xp_full).toBe(70);
    expect(res.capped).toBe(true);
    expect((await speakingXpRows(U.C)).length).toBe(before);
    expect(await count("select count(*) c from public.ssong_speaking_results where session_id=$1", [r.session_id])).toBe(10);
    const total = await one(
      "select coalesce(sum(xp),0)::int s from public.ssong_xp_events where user_id=$1 and kind in ('speaking','speaking_bonus')",
      [U.C],
    );
    expect(total.s).toBe(300);
  });

  it("만점 세트(150 + 20)는 300 상한에서 전부 지급된다", async () => {
    const r = await start(U.R);
    const res = await submit(U.R, r.session_id, payload(r.sentences, Array(10).fill("pass")));
    expect(res.xp_sentence).toBe(150);
    expect(res.xp_bonus).toBe(20);
    expect(res.xp_total).toBe(170);
    expect(res.capped).toBe(false);
  });

  it("어제(KST) 받은 XP 는 오늘 상한에 들어가지 않는다", async () => {
    await addSpeakingXp(U.Y, new Date(Date.now() - 86400e3).toISOString(), 300);
    const r = await start(U.Y);
    expect(r.today_speaking_xp).toBe(0);
    const res = await submit(U.Y, r.session_id, payload(r.sentences, ["pass", "selfY", ...Array(8).fill("fail")]));
    expect(res.xp_total).toBe(15 + 5 + 20);
    expect(res.capped).toBe(false);
  });

  it("단어 학습 XP 는 말하기 상한과 무관하다", async () => {
    // U.C 는 말하기 상한에 닿았지만 단어 세트는 그대로 XP 를 받는다
    const w = await rpc(U.C, "select public.ssong_start_session(10) r");
    const quiz = (await one("select quiz from public.ssong_study_sessions where id=$1", [w.session_id])).quiz as any[];
    const res = await rpc(U.C, "select public.ssong_submit_answers($1, $2::jsonb) r", [
      w.session_id,
      JSON.stringify(quiz.map((q) => ({ word_id: q.word_id, choice: q.answer }))),
    ]);
    expect(res.xp_total).toBe(quiz.length * 10 + 20);
  });
});

describe("출석·랭킹·대시보드 반영", () => {
  it("말하기 세트 제출만으로 오늘 출석 (상한으로 XP 0 이어도)", async () => {
    // U.T: 단어 학습 없음, 말하기 한 세트 제출
    const r = await start(U.T);
    await submit(U.T, r.session_id, payload(r.sentences, []));
    const st = await one("select * from public.ssong_streak($1, now())", [U.T]);
    expect(st).toEqual({ streak: 1, attended_today: true });
    // U.C 의 마지막 세트는 XP 0 이었지만 출석
    expect((await one("select * from public.ssong_streak($1, now())", [U.C])).attended_today).toBe(true);
  });

  it("말하기 세션 제출일이 연속 출석으로 이어진다 (어제 말하기 + 오늘 말하기)", async () => {
    // U.Y: 어제 제출된 말하기 세션(addSpeakingXp) + 오늘 제출
    expect(await one("select * from public.ssong_streak($1, now())", [U.Y])).toEqual({ streak: 2, attended_today: true });
    // 미제출 세션은 출석이 아니다
    const v = await one("select * from public.ssong_streak($1, now())", [U.V]);
    expect(v).toEqual({ streak: 0, attended_today: false });
  });

  it("단어 세트(set_bonus) 출석은 그대로", async () => {
    expect(await one("select * from public.ssong_streak($1, now())", [U.W])).toEqual({ streak: 1, attended_today: true });
  });

  it("주간 랭킹 XP 에 말하기 XP 가 포함된다", async () => {
    const r = await one("select public.ssong_weekly_ranking($1, now()) r", [U.R]);
    const me = r.r.entries.find((e: any) => e.is_me);
    expect(me.xp).toBe(170);
    expect(me.streak).toBe(1);
  });

  it("대시보드: 오늘·주간 XP, 출석, 잔디(단어 + 문장 수)에 반영", async () => {
    const d = await rpc(U.R, "select public.ssong_get_dashboard() r");
    expect(d.status).toBe("ok");
    expect(d.today_xp).toBe(170);
    expect(d.week_xp).toBe(170);
    expect(d.streak).toBe(1);
    expect(d.attended_today).toBe(true);
    expect(d.today_words).toBe(0); // 단어 수는 단어만
    const today = d.grass.find((g: any) => g.date === d.today);
    expect(today.count).toBe(10);

    // A: 말하기 1세트(10문장) → 잔디 10, XP 80
    const a = await rpc(U.A, "select public.ssong_get_dashboard() r");
    expect(a.today_xp).toBe(80);
    expect(a.grass.find((g: any) => g.date === a.today).count).toBe(10);

    // C: 단어 10개 + 말하기 2세트(20문장) → 잔디 30, 단어 수 10, XP = 말하기 300(넣은 140 포함, 상한) + 단어 120
    const c = await rpc(U.C, "select public.ssong_get_dashboard() r");
    expect(c.today_words).toBe(10);
    expect(c.grass.find((g: any) => g.date === c.today).count).toBe(30);
    expect(c.today_xp).toBe(300 + 120);
  });
});

describe("기존 데이터·제약", () => {
  it("마이그레이션 전 XP 기록은 그대로", async () => {
    const after = await rows(
      "select id, user_id, session_id, kind, xp, created_at from public.ssong_xp_events where id = any($1::bigint[]) order by id",
      [xpBefore.map((x) => x.id)],
    );
    expect(after).toEqual(xpBefore);
    expect(xpBefore.length).toBe(2);
  });

  it("XP 기록 제약: 세션 하나만, 말하기 kind 는 말하기 세션에만", async () => {
    const study = (await one("select id from public.ssong_study_sessions where user_id=$1 limit 1", [U.W])).id;
    const speaking = (await one("select id from public.ssong_speaking_sessions where user_id=$1 limit 1", [U.A])).id;
    const ins = (sid: string | null, spk: string | null, kind: string) =>
      db.query(
        "insert into public.ssong_xp_events (user_id, session_id, speaking_session_id, kind, xp) values ($1,$2,$3,$4,1)",
        [U.W, sid, spk, kind],
      );
    await expect(ins(null, null, "correct")).rejects.toThrow();
    await expect(ins(study, speaking, "correct")).rejects.toThrow();
    await expect(ins(study, null, "speaking")).rejects.toThrow();
    await expect(ins(null, speaking, "set_bonus")).rejects.toThrow();
    await expect(ins(null, speaking, "speaking_bonus")).rejects.toThrow(/unique|duplicate/); // A 세션에 이미 있음
  });

  it("새 테이블 RLS 켜짐, 내부 함수는 클라이언트 실행 불가", async () => {
    const rls = await rows(
      "select relname, relrowsecurity from pg_class where relname in ('ssong_sentences','ssong_sentence_tracks','ssong_speaking_sessions','ssong_speaking_results') order by relname",
    );
    expect(rls.every((r) => r.relrowsecurity)).toBe(true);
    expect(rls).toHaveLength(4);
    const priv = async (fn: string, role: string) =>
      (await one(`select has_function_privilege($1, $2, 'execute') p`, [role, fn])).p as boolean;
    for (const fn of [
      "public.ssong_speaking_score(text, text)",
      "public.ssong_speaking_words(text)",
      "public.ssong_speaking_rules()",
      "public.ssong_speaking_award(int, int, int, int)",
      "public.ssong_speaking_xp_today(uuid, timestamptz)",
      "public.ssong_speaking_payload(uuid, boolean)",
      "public.ssong_speaking_result(uuid, text)",
      "public.ssong_streak(uuid, timestamptz)",
    ]) {
      expect(await priv(fn, "authenticated"), fn).toBe(false);
      expect(await priv(fn, "anon"), fn).toBe(false);
    }
    for (const fn of ["public.ssong_start_speaking()", "public.ssong_submit_speaking(uuid, jsonb)", "public.ssong_get_dashboard()"]) {
      expect(await priv(fn, "authenticated"), fn).toBe(true);
      expect(await priv(fn, "anon"), fn).toBe(false);
    }
  });
});
