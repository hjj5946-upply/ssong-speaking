// M6-A 문장 만들기(단어 순서 맞추기) 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음)
// Supabase 흉내는 speaking.db.test.ts 와 같다. 문장 만들기(BUILD) 직전까지 적용 → 기존 단어·말하기 XP 기록을 만들고 → BUILD 적용.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIG_DIR = join(__dirname, "..", "migrations");
const BUILD = "20261217000000_ssong_sentence_build.sql";

// 기대값은 콘텐츠 파일에서 계산한다 (콘텐츠를 더해도 숫자를 손으로 고치지 않게)
const CONTENT_DIR = join(__dirname, "..", "..", "content", "sentences", "en");
const CONTENT = readdirSync(CONTENT_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(CONTENT_DIR, f), "utf8")) as { level: number; sentences: { tracks: string[] }[] });

// A: 기본 흐름(daily Lv0), B: 다른 사용자, T: 트랙 문장 있음(business Lv5), F: 트랙 문장 0개(business Lv1), P: 미시도 우선(daily Lv1), V: vocab,
// C/D/E: 상한 경계, Y: 어제 XP, S: 말하기 상한 도달, R: 랭킹·대시보드, U: 미응답 마감, X: 이어하기·만료,
// J: 콘텐츠 없음(ja), N: 설정 없음, W: 기존 단어·말하기 기록
const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  T: "12121212-0000-4000-8000-000000000003",
  P: "13131313-0000-4000-8000-000000000004",
  V: "14141414-0000-4000-8000-000000000005",
  C: "cccccccc-0000-4000-8000-000000000006",
  D: "dddddddd-0000-4000-8000-000000000007",
  E: "eeeeeeee-0000-4000-8000-000000000008",
  Y: "15151515-0000-4000-8000-000000000009",
  S: "16161616-0000-4000-8000-000000000010",
  R: "17171717-0000-4000-8000-000000000011",
  Q: "18181818-0000-4000-8000-000000000012",
  X: "19191919-0000-4000-8000-000000000013",
  J: "20202020-0000-4000-8000-000000000014",
  N: "21212121-0000-4000-8000-000000000015",
  W: "22222222-0000-4000-8000-000000000016",
  F: "23232323-0000-4000-8000-000000000017",
} as const;

const SETTINGS: Partial<Record<keyof typeof U, [string, string, number]>> = {
  A: ["en", "daily", 0],
  B: ["en", "daily", 0],
  T: ["en", "business", 5],
  P: ["en", "daily", 1],
  V: ["en", "vocab", 3],
  C: ["en", "daily", 2],
  D: ["en", "daily", 2],
  E: ["en", "daily", 2],
  Y: ["en", "daily", 2],
  S: ["en", "daily", 3],
  R: ["en", "business", 2],
  Q: ["en", "daily", 4],
  X: ["en", "daily", 4],
  J: ["ja", "daily", 0],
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
const start = (uid: string | null) => rpc(uid, "select public.ssong_start_build() r");
const answer = (uid: string | null, sid: string | null, ord: number | null, order: unknown) =>
  rpc(uid, "select public.ssong_answer_build($1, $2, $3::int[]) r", [sid, ord, order]);
const finish = (uid: string | null, sid: string | null) => rpc(uid, "select public.ssong_finish_build($1) r", [sid]);
const buildXpRows = (uid: string) =>
  rows(
    "select kind, xp from public.ssong_xp_events where user_id=$1 and kind in ('build','build_bonus') order by created_at, kind",
    [uid],
  );
const words = async (text: string) => (await one("select public.ssong_speaking_words($1) w", [text])).w as string[];

/** 세션에 저장된 문항(정답 포함, 슈퍼유저로 읽음) */
type StoredItem = { sentence_id: string; sentence: string; translation: string; tokens: string[]; perm: number[] };
const storedItems = async (sid: string) =>
  (await one("select items from public.ssong_build_sessions where id=$1", [sid])).items as StoredItem[];

/** 정답 순서: 원래 위치 순서로 조각 id 를 늘어놓는다 */
const correctOrder = (item: StoredItem) =>
  item.perm.map((_, k) => k + 1).sort((a, b) => item.perm[a - 1]! - item.perm[b - 1]!);
const textOf = (item: StoredItem, order: number[]) => order.map((id) => item.tokens[item.perm[id - 1]! - 1]).join(" ");

/** 정규화한 단어열이 정답과 다른 순서 (정답 순서를 한 칸씩 돌려 찾는다) */
async function wrongOrder(item: StoredItem): Promise<number[]> {
  const base = correctOrder(item);
  const target = (await words(item.sentence)).join(" ");
  for (let r = 1; r < base.length; r += 1) {
    const order = [...base.slice(r), ...base.slice(0, r)];
    if ((await words(textOf(item, order))).join(" ") !== target) return order;
  }
  throw new Error(`틀린 순서를 만들 수 없는 문장: ${item.sentence}`);
}

/** 세트 전체에 답한다. plan[i]: true = 정답, false = 오답, null = 답하지 않음 */
async function answerAll(uid: string, sid: string, plan: (boolean | null)[]) {
  const items = await storedItems(sid);
  const out: any[] = [];
  for (const [i, item] of items.entries()) {
    const p = plan[i] === undefined ? true : plan[i];
    if (p === null) continue;
    out.push(await answer(uid, sid, i + 1, p ? correctOrder(item) : await wrongOrder(item)));
  }
  return out;
}

/** 세트 하나를 시작해 plan 대로 답하고 마감한다 */
async function playSet(uid: string, plan: (boolean | null)[] = []) {
  const s = await start(uid);
  expect(s.status).toBe("ok");
  await answerAll(uid, s.session_id, plan.length ? plan : Array(10).fill(true));
  return { start: s, result: await finish(uid, s.session_id) };
}

/** 오늘 이미 받은 문장 만들기 XP 를 직접 넣는다 (마감된 빈 세션 + XP 기록, 슈퍼유저) */
async function addBuildXp(uid: string, at: string, xp: number) {
  const sid = (
    await one(
      "insert into public.ssong_build_sessions (user_id, lang, level, purpose, track, items, status, completed, created_at, submitted_at) values ($1,'en',0,'daily','daily','[]','submitted',true,$2::timestamptz,$2::timestamptz) returning id",
      [uid, at],
    )
  ).id;
  await db.query(
    "insert into public.ssong_xp_events (user_id, build_session_id, kind, xp, created_at) values ($1,$2,'build',$3,$4::timestamptz)",
    [uid, sid, xp, at],
  );
}

/** 문항 하나짜리 세션을 직접 만든다 (정규화·중복 단어 검사용). tokens 는 정답 순서, perm 은 표시 순서 */
async function customSession(uid: string, sentence: string, tokens: string[], perm: number[]) {
  const sid0 = (await one("select id from public.ssong_sentences limit 1")).id;
  return (
    await one(
      "insert into public.ssong_build_sessions (user_id, lang, level, purpose, track, items) values ($1,'en',0,'daily','daily',$2::jsonb) returning id",
      [uid, JSON.stringify([{ sentence_id: sid0, sentence, translation: "번역", tokens, perm }])],
    )
  ).id as string;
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
  for (const f of files.filter((f) => f < BUILD)) await db.exec(sql(f));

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

  // W: 문장 만들기 이전의 단어 세트 + 말하기 세트 → 마이그레이션 뒤에도 XP 기록이 그대로인지 확인
  const w = await rpc(U.W, "select public.ssong_start_session(10) r");
  const quiz = (await one("select quiz from public.ssong_study_sessions where id=$1", [w.session_id])).quiz as any[];
  await rpc(U.W, "select public.ssong_submit_answers($1, $2::jsonb) r", [
    w.session_id,
    JSON.stringify(quiz.map((q) => ({ word_id: q.word_id, choice: q.answer }))),
  ]);
  const sp = await rpc(U.W, "select public.ssong_start_speaking() r");
  await rpc(U.W, "select public.ssong_submit_speaking($1, $2::jsonb) r", [
    sp.session_id,
    JSON.stringify(sp.sentences.map((s: any) => ({ sentence_id: s.id, mode: "self", self_passed: true, attempts: 1 }))),
  ]);
  xpBefore = await rows(
    "select id, user_id, session_id, speaking_session_id, kind, xp, created_at from public.ssong_xp_events order by id",
  );

  await db.exec(sql(BUILD));
  for (const f of files.filter((f) => f > BUILD)) await db.exec(sql(f));
}, 120_000);

describe("조각 나누기·섞기", () => {
  it("공백 기준, 구두점은 단어에 붙은 채", async () => {
    const t = await one("select public.ssong_build_tokens($1) t", ["  Hello,  nice to meet you. "]);
    expect(t.t).toEqual(["Hello,", "nice", "to", "meet", "you."]);
    expect((await one("select public.ssong_build_tokens($1) t", [""])).t).toEqual([]);
  });

  it("서로 다른 조각이 2개 이상이면 섞은 결과가 원래 순서와 다르다", async () => {
    for (let i = 0; i < 40; i += 1) {
      expect((await one("select public.ssong_build_shuffle($1::text[]) p", [["Water,", "please."]])).p).toEqual([2, 1]);
      const p = (await one("select public.ssong_build_shuffle($1::text[]) p", [["I", "am", "I"]])).p as number[];
      const shown = p.map((x) => ["I", "am", "I"][x - 1]);
      expect(shown).not.toEqual(["I", "am", "I"]);
      expect([...p].sort()).toEqual([1, 2, 3]);
    }
    // 모두 같은 조각이면 어떤 순서든 허용(순열이기만 하면 됨), 조각 1개·0개
    expect([...(await one("select public.ssong_build_shuffle($1::text[]) p", [["a", "a"]])).p].sort()).toEqual([1, 2]);
    expect((await one("select public.ssong_build_shuffle($1::text[]) p", [["Hi."]])).p).toEqual([1]);
    expect((await one("select public.ssong_build_shuffle($1::text[]) p", [[]])).p).toEqual([]);
  });

  it("규칙 값: 정답 10, 보너스 20, 하루 300, 세트 10 (단어 학습 ssong_xp_for 와 같은 10/20)", async () => {
    expect(await one("select * from public.ssong_build_rules()")).toEqual({
      correct_xp: 10,
      bonus_xp: 20,
      daily_cap: 300,
      set_size: 10,
    });
    expect(await one("select * from public.ssong_xp_for(1)")).toEqual({ correct_xp: 10, bonus_xp: 20 });
  });
});

describe("시작 ssong_start_build", () => {
  it("응답에 정답 문장·정답 순서가 없다 (키 집합), 조각은 문장의 정확한 단어 집합, 표시 순서 ≠ 원래 순서", async () => {
    const r = await start(U.A);
    expect(r.status).toBe("ok");
    expect(Object.keys(r).sort()).toEqual(
      [
        "daily_cap",
        "filled_from_daily",
        "items",
        "lang",
        "level",
        "purpose",
        "resumed",
        "session_id",
        "status",
        "today_build_xp",
        "track",
      ].sort(),
    );
    expect(r.resumed).toBe(false);
    expect(r.daily_cap).toBe(300);
    expect(r.today_build_xp).toBe(0);
    expect(r.items).toHaveLength(10);
    const stored = await storedItems(r.session_id);
    const json = JSON.stringify(r);
    for (const [i, item] of r.items.entries()) {
      expect(Object.keys(item).sort()).toEqual(["answered", "ord", "pieces", "translation"]);
      expect(item.ord).toBe(i + 1);
      expect(item.answered).toBe(false);
      const s = stored[i]!;
      expect(item.translation).toBe(s.translation);
      // 정답 문장 문자열·정답 순서 배열이 응답 어디에도 없다
      expect(json.includes(s.sentence)).toBe(false);
      expect(json.includes(JSON.stringify(s.perm))).toBe(false);
      // 조각: {id, text}, id 는 표시 순서대로 1..n (id 가 원래 위치를 알려 주지 않는다)
      for (const p of item.pieces) expect(Object.keys(p).sort()).toEqual(["id", "text"]);
      expect(item.pieces.map((p: any) => p.id)).toEqual(item.pieces.map((_: any, k: number) => k + 1));
      // 조각 텍스트 = 문장을 공백으로 나눈 조각의 정확한 다중집합
      const tokens = (await one("select public.ssong_build_tokens($1) t", [s.sentence])).t as string[];
      expect(item.pieces.map((p: any) => p.text).sort()).toEqual([...tokens].sort());
      // 표시 순서는 원래 순서와 다르다 (서로 다른 조각이 2개 이상일 때)
      if (new Set(tokens).size >= 2) {
        expect(item.pieces.map((p: any) => p.text)).not.toEqual(tokens);
        expect(correctOrder(s)).not.toEqual(item.pieces.map((p: any) => p.id));
      }
    }
    // 설정 레벨·트랙 문장
    expect(
      await count(
        "select count(*) c from public.ssong_sentences s where s.id = any($1::uuid[]) and s.level = 0 and exists (select 1 from public.ssong_sentence_tracks t where t.sentence_id = s.id and t.track = 'daily')",
        [stored.map((s) => s.sentence_id)],
      ),
    ).toBe(10);
    expect(new Set(stored.map((s) => s.sentence_id)).size).toBe(10);
  });

  it("시드의 모든 문장을 섞어도 표시 순서가 원래 문장과 같은 경우가 없다", async () => {
    const all = await rows("select sentence from public.ssong_sentences");
    expect(all.length).toBeGreaterThan(0);
    for (const { sentence } of all) {
      const r = await one(
        "select t.t, public.ssong_build_shuffle(t.t) p from (select public.ssong_build_tokens($1) t) t",
        [sentence],
      );
      const tokens = r.t as string[];
      const shown = (r.p as number[]).map((x) => tokens[x - 1]);
      if (new Set(tokens).size >= 2) expect(shown, sentence).not.toEqual(tokens);
    }
  });

  // 트랙 문장 수는 콘텐츠를 더하면 늘어나므로 실제 개수로 기대값을 정한다 (말하기 테스트와 같은 방식)
  it("트랙 문장 수에 따라 같은 레벨 daily 로 채운다 (business Lv5)", async () => {
    const r = await start(U.T);
    expect(r.status).toBe("ok");
    expect(r.items).toHaveLength(10);
    const business = await rows(
      "select s.id from public.ssong_sentences s join public.ssong_sentence_tracks t on t.sentence_id = s.id where s.level = 5 and t.track = 'business'",
    );
    const n = business.length;
    expect(n).toBeGreaterThan(0);
    const fromTrack = Math.min(n, 10);
    expect(r.filled_from_daily).toBe(n < 10);
    const ids = (await storedItems(r.session_id)).map((s) => s.sentence_id);
    const businessIds = new Set(business.map((t) => t.id));
    // 트랙 문장이 먼저. 모자라면 트랙 문장 전부가 들어간다
    expect(ids.slice(0, fromTrack).every((id) => businessIds.has(id))).toBe(true);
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
    expect(inTrack).toBe(0); // 콘텐츠가 바뀌어 트랙 문장이 생기면 이 테스트를 다시 세워야 한다
    expect(file.sentences.filter((s) => s.tracks.includes("daily")).length).toBeGreaterThanOrEqual(10);
    expect(
      await count(
        "select count(*) c from public.ssong_sentences s join public.ssong_sentence_tracks t on t.sentence_id = s.id where s.level = $1 and t.track = 'business'",
        [level],
      ),
    ).toBe(inTrack);

    const r = await start(U.F);
    expect(r.status).toBe("ok");
    expect(r.items).toHaveLength(10);
    expect(r.filled_from_daily).toBe(true);
    const ids = (await storedItems(r.session_id)).map((s) => s.sentence_id);
    expect(
      await count(
        "select count(*) c from public.ssong_sentences s where s.id = any($1::uuid[]) and s.level = $2 and exists (select 1 from public.ssong_sentence_tracks t where t.sentence_id = s.id and t.track = 'daily')",
        [ids, level],
      ),
    ).toBe(10);
  });

  it("아직 답하지 않은 문장을 먼저 (daily Lv1 40개 → 4세트가 서로 겹치지 않음)", async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 4; i += 1) {
      const { start: s, result } = await playSet(U.P, Array(10).fill(false));
      expect(s.resumed).toBe(false);
      expect(result.status).toBe("ok");
      for (const item of await storedItems(s.session_id)) {
        expect(seen.has(item.sentence_id)).toBe(false);
        seen.add(item.sentence_id);
      }
    }
    expect(seen.size).toBe(40);
    const fifth = await start(U.P);
    expect(fifth.items).toHaveLength(10);
  });

  it("vocab 은 트랙 필터 없이 레벨 전체", async () => {
    const r = await start(U.V);
    expect(r.track).toBeNull();
    expect(r.filled_from_daily).toBe(false);
    const ids = (await storedItems(r.session_id)).map((s) => s.sentence_id);
    expect(await count("select count(*) c from public.ssong_sentences where id = any($1::uuid[]) and level = 3", [ids])).toBe(
      10,
    );
  });

  it("이어하기: 12시간 안의 미마감 세트, 답한 문항만 결과(정답 문장 포함)를 담는다", async () => {
    const r = await start(U.X);
    const items = await storedItems(r.session_id);
    await answer(U.X, r.session_id, 1, correctOrder(items[0]!));
    await answer(U.X, r.session_id, 2, await wrongOrder(items[1]!));
    const again = await start(U.X);
    expect(again.resumed).toBe(true);
    expect(again.session_id).toBe(r.session_id);
    expect(again.items.map((i: any) => i.pieces)).toEqual(r.items.map((i: any) => i.pieces));
    expect(again.items[0]).toMatchObject({ answered: true, correct: true, sentence: items[0]!.sentence });
    expect(again.items[1]).toMatchObject({ answered: true, correct: false, sentence: items[1]!.sentence });
    for (const [i, item] of again.items.slice(2).entries()) {
      expect(Object.keys(item).sort()).toEqual(["answered", "ord", "pieces", "translation"]);
      expect(JSON.stringify(again).includes(items[i + 2]!.sentence)).toBe(false);
    }
  });

  it("설정을 바꾼 뒤에는 이어하지 않는다, 12시간이 지난 세트는 이어하지 않고 답변도 expired", async () => {
    const r = await start(U.X);
    expect(r.resumed).toBe(true);
    await db.query("update public.ssong_user_settings set updated_at = now() where user_id=$1", [U.X]);
    const fresh = await start(U.X);
    expect(fresh.resumed).toBe(false);
    expect(fresh.session_id).not.toBe(r.session_id);

    // 두 세트 모두 13시간 전에 만든 것으로 바꾸고 설정 변경 시각은 그보다 앞으로 → 12시간 규칙만 남는다
    await db.query("update public.ssong_build_sessions set created_at = now() - interval '13 hours' where id = any($1::uuid[])", [
      [r.session_id, fresh.session_id],
    ]);
    await db.query("update public.ssong_user_settings set updated_at = now() - interval '1 day' where user_id=$1", [U.X]);
    const item = (await storedItems(fresh.session_id))[0]!;
    expect(await answer(U.X, fresh.session_id, 1, correctOrder(item))).toEqual({ status: "expired" });
    const third = await start(U.X);
    expect(third.resumed).toBe(false);
    expect(third.session_id).not.toBe(fresh.session_id);
  });

  it("콘텐츠 없음·설정 없음·비로그인", async () => {
    expect(await start(U.J)).toEqual({ status: "no_content", lang: "ja", level: 0, purpose: "daily" });
    expect(await start(U.N)).toEqual({ status: "no_settings" });
    expect(await start(null)).toEqual({ status: "not_authenticated" });
  });
});

describe("답변 ssong_answer_build", () => {
  let sid = "";
  let items: StoredItem[] = [];

  it("정답/오답 판정, 답한 뒤에만 정답 문장·번역을 준다", async () => {
    const r = await start(U.A); // 첫 테스트에서 만든 세트 이어하기
    expect(r.resumed).toBe(true);
    sid = r.session_id;
    items = await storedItems(sid);
    const ok = await answer(U.A, sid, 1, correctOrder(items[0]!));
    expect(ok).toEqual({
      status: "ok",
      session_id: sid,
      ord: 1,
      correct: true,
      sentence: items[0]!.sentence,
      translation: items[0]!.translation,
    });
    const bad = await answer(U.A, sid, 2, await wrongOrder(items[1]!));
    expect(bad.status).toBe("ok");
    expect(bad.correct).toBe(false);
    expect(bad.sentence).toBe(items[1]!.sentence);
    // 다른 문항의 정답은 여전히 응답에 없다
    expect(JSON.stringify(bad).includes(items[2]!.sentence)).toBe(false);
  });

  it("문항당 한 번만: 재답변(다른 순서)·같은 요청 재전송 모두 첫 결과 그대로", async () => {
    const again = await answer(U.A, sid, 2, correctOrder(items[1]!));
    expect(again.status).toBe("already_answered");
    expect(again.correct).toBe(false);
    const same = await answer(U.A, sid, 1, correctOrder(items[0]!));
    expect(same.status).toBe("already_answered");
    expect(same.correct).toBe(true);
    // 이미 답한 문항은 형식이 틀린 입력이어도 첫 결과를 돌려준다(아무것도 바꾸지 않음)
    expect((await answer(U.A, sid, 1, null)).status).toBe("already_answered");
    expect(await count("select count(*) c from public.ssong_build_results where session_id=$1", [sid])).toBe(2);
    expect(
      (await one("select correct from public.ssong_build_results where session_id=$1 and ord=2", [sid])).correct,
    ).toBe(false);
  });

  it("순열이 아닌 입력은 invalid_order 이고 아무것도 저장하지 않는다", async () => {
    const item = items[2]!;
    const good = correctOrder(item);
    const n = good.length;
    const bad: unknown[] = [
      null,
      [],
      good.slice(0, n - 1), // 개수 부족
      [...good, good[0]], // 개수 초과(중복)
      [...good.slice(0, n - 1), good[0]], // 중복 id
      [...good.slice(0, n - 1), n + 1], // 범위 밖 id
      [...good.slice(0, n - 1), 0],
      [...good.slice(0, n - 1), -1],
      [...good.slice(0, n - 1), null], // null 원소
    ];
    for (const [i, order] of bad.entries()) {
      expect((await answer(U.A, sid, 3, order)).status, `case ${i}`).toBe("invalid_order");
    }
    // 2차원 배열
    expect(
      (await rpc(U.A, "select public.ssong_answer_build($1, 3, $2::int[]) r", [sid, `{{${good.join(",")}}}`])).status,
    ).toBe("invalid_order");
    // 문항 번호가 범위 밖
    for (const ord of [0, 11, null]) expect((await answer(U.A, sid, ord, good)).status).toBe("invalid_order");
    expect(await count("select count(*) c from public.ssong_build_results where session_id=$1 and ord=3", [sid])).toBe(0);
    // 그 뒤 정상 답변
    expect((await answer(U.A, sid, 3, good)).correct).toBe(true);
  });

  it("정규화(대소문자·구두점·아포스트로피)한 단어열로 판정", async () => {
    // 정답 문장은 "Don't stop, Tom." 인데 조각 텍스트가 대소문자·구두점이 다르다
    const s1 = await customSession(U.N, "Don't stop, Tom.", ["dont", "STOP", "tom!"], [3, 1, 2]);
    expect((await answer(U.N, s1, 1, [2, 3, 1])).correct).toBe(true);
    const s2 = await customSession(U.N, "Don't stop, Tom.", ["dont", "STOP", "tom!"], [3, 1, 2]);
    expect((await answer(U.N, s2, 1, [1, 2, 3])).correct).toBe(false);
  });

  it("같은 단어가 겹치는 문장: 같은 단어끼리 자리가 바뀌어도 정답", async () => {
    // "I think I can." → 조각 I | think | I | can. (id 1 → I(1), id 2 → can.(4), id 3 → I(3), id 4 → think(2))
    const tokens = ["I", "think", "I", "can."];
    const s1 = await customSession(U.N, "I think I can.", tokens, [1, 4, 3, 2]);
    expect((await answer(U.N, s1, 1, [1, 4, 3, 2])).correct).toBe(true); // 원래 자리
    const s2 = await customSession(U.N, "I think I can.", tokens, [1, 4, 3, 2]);
    expect((await answer(U.N, s2, 1, [3, 4, 1, 2])).correct).toBe(true); // 두 "I" 를 바꿔 씀
    const s3 = await customSession(U.N, "I think I can.", tokens, [1, 4, 3, 2]);
    expect((await answer(U.N, s3, 1, [1, 3, 4, 2])).correct).toBe(false); // I I think can.
    // 시드 문장 중 같은 단어가 겹치는 문장도 실제 세트에서 확인
    const dup = await rows(
      "select id, sentence from public.ssong_sentences s where (select count(*) from unnest(public.ssong_speaking_words(s.sentence))) > (select count(distinct w) from unnest(public.ssong_speaking_words(s.sentence)) w) limit 1",
    );
    expect(dup.length).toBe(1);
  });

  it("다른 사람의 세션은 답·마감할 수 없다 (not_found), 테이블 직접 접근 차단", async () => {
    const b = await start(U.B);
    const bi = await storedItems(b.session_id);
    expect(await answer(U.A, b.session_id, 1, correctOrder(bi[0]!))).toEqual({ status: "not_found" });
    expect(await finish(U.A, b.session_id)).toEqual({ status: "not_found" });
    expect(await count("select count(*) c from public.ssong_build_results where session_id=$1", [b.session_id])).toBe(0);
    expect((await one("select status from public.ssong_build_sessions where id=$1", [b.session_id])).status).toBe(
      "started",
    );

    // 세션 테이블: 권한 없음 (정답 포함)
    await expect(as(U.A, "select * from public.ssong_build_sessions")).rejects.toThrow(/permission denied/);
    await expect(as(U.A, "select items from public.ssong_build_sessions where user_id=$1", [U.A])).rejects.toThrow(
      /permission denied/,
    );
    // 결과: 본인 행만, 쓰기 불가
    const own = await as(U.A, "select user_id from public.ssong_build_results");
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((r) => r.user_id === U.A)).toBe(true);
    expect(await as(U.T, "select * from public.ssong_build_results")).toHaveLength(0);
    await expect(
      as(U.A, "update public.ssong_build_results set correct = true where user_id = $1", [U.A]),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(U.A, "insert into public.ssong_build_results (session_id, ord, sentence_id, user_id, answered, correct, answered_at) values ($1, 9, $2, $3, true, true, now())", [
        sid,
        items[8]!.sentence_id,
        U.A,
      ]),
    ).rejects.toThrow(/permission denied/);
    // 비로그인(anon)은 RPC 실행 불가, 로그인 없는 호출
    for (const q of [
      "select public.ssong_start_build()",
      "select public.ssong_answer_build(null, null, null)",
      "select public.ssong_finish_build(null)",
    ]) {
      await expect(as(null, q, [], "anon")).rejects.toThrow(/permission denied/);
    }
    expect(await answer(null, sid, 1, [1])).toEqual({ status: "not_authenticated" });
    expect(await finish(null, sid)).toEqual({ status: "not_authenticated" });
    expect(await finish(U.A, null)).toEqual({ status: "not_found" });
  });
});

describe("마감 ssong_finish_build", () => {
  it("XP: 정답 10 × 개수 + 완료 보너스 20, 결과 목록", async () => {
    const r = await start(U.A); // 1·3 정답, 2 오답 상태로 이어하기
    expect(r.resumed).toBe(true);
    const sid = r.session_id;
    const items = await storedItems(sid);
    const plan = [null, null, null, true, true, true, false, false, true, true];
    for (const [i, p] of plan.entries()) {
      if (p === null) continue;
      await answer(U.A, sid, i + 1, p ? correctOrder(items[i]!) : await wrongOrder(items[i]!));
    }
    const res = await finish(U.A, sid);
    expect(res.status).toBe("ok");
    expect(res.total).toBe(10);
    expect(res.answered).toBe(10);
    expect(res.completed).toBe(true);
    expect(res.correct).toBe(7);
    expect(res.xp_sentence).toBe(70);
    expect(res.xp_bonus).toBe(20);
    expect(res.xp_total).toBe(90);
    expect(res.xp_full).toBe(90);
    expect(res.capped).toBe(false);
    expect(res.today_build_xp).toBe(90);
    expect(res.daily_cap).toBe(300);
    expect(res.results.map((x: any) => x.correct)).toEqual([true, false, true, true, true, true, false, false, true, true]);
    expect(res.results.map((x: any) => x.ord)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(res.results[0]).toEqual({
      ord: 1,
      sentence_id: items[0]!.sentence_id,
      sentence: items[0]!.sentence,
      translation: items[0]!.translation,
      answered: true,
      correct: true,
    });
    expect(await buildXpRows(U.A)).toEqual([
      { kind: "build", xp: 70 },
      { kind: "build_bonus", xp: 20 },
    ]);
  });

  it("재마감은 멱등: 저장된 결과 그대로, XP 중복 없음, 마감 뒤 답변 불가", async () => {
    const sid = (await one("select id from public.ssong_build_sessions where user_id=$1 and status='submitted'", [U.A])).id;
    const again = await finish(U.A, sid);
    expect(again.status).toBe("already_finished");
    expect(again.xp_total).toBe(90);
    expect(again.correct).toBe(7);
    expect(await buildXpRows(U.A)).toHaveLength(2);
    // 이미 답한 문항은 저장된 결과, 마감된 세션은 새 답을 받지 않는다(모두 답했으므로 already_answered)
    expect((await answer(U.A, sid, 2, [1])).status).toBe("already_answered");
  });

  it("답하지 않은 문항은 오답, 모두 답하지 않았으면 보너스 없음", async () => {
    const s = await start(U.Q);
    const items = await storedItems(s.session_id);
    await answer(U.Q, s.session_id, 1, correctOrder(items[0]!));
    await answer(U.Q, s.session_id, 2, correctOrder(items[1]!));
    await answer(U.Q, s.session_id, 3, await wrongOrder(items[2]!));
    const res = await finish(U.Q, s.session_id);
    expect(res.status).toBe("ok");
    expect(res.answered).toBe(3);
    expect(res.completed).toBe(false);
    expect(res.correct).toBe(2);
    expect(res.xp_sentence).toBe(20);
    expect(res.xp_bonus).toBe(0);
    expect(res.xp_full).toBe(20);
    expect(res.capped).toBe(false);
    expect(res.results.map((x: any) => x.answered)).toEqual([true, true, true, ...Array(7).fill(false)]);
    expect(res.results.map((x: any) => x.correct)).toEqual([true, true, false, ...Array(7).fill(false)]);
    expect(await count("select count(*) c from public.ssong_build_results where session_id=$1", [s.session_id])).toBe(10);
    expect(await buildXpRows(U.Q)).toEqual([{ kind: "build", xp: 20 }]);
    // 마감 뒤 남은 문항에는 답할 수 없다
    expect(await answer(U.Q, s.session_id, 4, correctOrder(items[3]!))).toEqual({ status: "finished" });
    // 끝까지 하지 않은 세트는 출석이 아니다(단어 세트 보너스 규칙과 같음)
    expect(await one("select * from public.ssong_streak($1, now())", [U.Q])).toEqual({ streak: 0, attended_today: false });
  });

  it("하나도 답하지 않고 마감: XP 0, 기록 행 없음", async () => {
    const s = await start(U.Q);
    const res = await finish(U.Q, s.session_id);
    expect(res.xp_total).toBe(0);
    expect(res.xp_full).toBe(0);
    expect(res.capped).toBe(false);
    expect(res.correct).toBe(0);
    expect(await buildXpRows(U.Q)).toHaveLength(1);
  });
});

describe("하루 문장 만들기 XP 상한 300 (KST)", () => {
  it("오늘 180 + 만점 세트(120) = 정확히 300, 잘리지 않음 → 그 뒤 세트는 XP 0·행 없음", async () => {
    await addBuildXp(U.C, new Date().toISOString(), 180);
    const s = await start(U.C);
    expect(s.today_build_xp).toBe(180);
    await answerAll(U.C, s.session_id, Array(10).fill(true));
    const res = await finish(U.C, s.session_id);
    expect(res.xp_sentence).toBe(100);
    expect(res.xp_bonus).toBe(20);
    expect(res.capped).toBe(false);
    expect(res.today_build_xp).toBe(300);

    const before = (await buildXpRows(U.C)).length;
    const { result } = await playSet(U.C);
    expect(result.status).toBe("ok");
    expect(result.correct).toBe(10);
    expect(result.xp_total).toBe(0);
    expect(result.xp_full).toBe(120);
    expect(result.capped).toBe(true);
    expect(result.today_build_xp).toBe(300);
    expect((await buildXpRows(U.C)).length).toBe(before);
    expect(
      await count(
        "select count(*) c from public.ssong_xp_events where build_session_id=$1",
        [(await one("select id from public.ssong_build_sessions where user_id=$1 order by created_at desc limit 1", [U.C])).id],
      ),
    ).toBe(0);
    // 상한 뒤에도 재마감은 같은 값
    const again = await finish(U.C, (await one("select id from public.ssong_build_sessions where user_id=$1 order by created_at desc limit 1", [U.C])).id);
    expect(again.status).toBe("already_finished");
    expect(again.capped).toBe(true);
    expect(again.xp_total).toBe(0);
  });

  it("오늘 181 + 만점 세트: 보너스 20 먼저, 정답 XP 99 (1 절단)", async () => {
    await addBuildXp(U.D, new Date().toISOString(), 181);
    const { result } = await playSet(U.D);
    expect(result.xp_bonus).toBe(20);
    expect(result.xp_sentence).toBe(99);
    expect(result.xp_total).toBe(119);
    expect(result.capped).toBe(true);
    expect(result.today_build_xp).toBe(300);
  });

  it("오늘 299: 남은 1은 보너스로, 정답 XP 0 (정답 XP 행 없음)", async () => {
    await addBuildXp(U.E, new Date().toISOString(), 299);
    const { result } = await playSet(U.E);
    expect(result.xp_bonus).toBe(1);
    expect(result.xp_sentence).toBe(0);
    expect(result.capped).toBe(true);
    expect(await buildXpRows(U.E)).toEqual([
      { kind: "build", xp: 299 },
      { kind: "build_bonus", xp: 1 },
    ]);
  });

  it("어제(KST) 받은 XP 는 오늘 상한에 들어가지 않는다", async () => {
    await addBuildXp(U.Y, new Date(Date.now() - 86400e3).toISOString(), 300);
    const { start: s, result } = await playSet(U.Y, [true, true, ...Array(8).fill(false)]);
    expect(s.today_build_xp).toBe(0);
    expect(result.xp_total).toBe(20 + 20);
    expect(result.capped).toBe(false);
  });

  it("단어·말하기 XP 와 상한은 서로 독립", async () => {
    // U.C 는 문장 만들기 상한에 닿았지만 단어 세트·말하기 세트는 그대로 XP 를 받는다
    const w = await rpc(U.C, "select public.ssong_start_session(10) r");
    const quiz = (await one("select quiz from public.ssong_study_sessions where id=$1", [w.session_id])).quiz as any[];
    const wr = await rpc(U.C, "select public.ssong_submit_answers($1, $2::jsonb) r", [
      w.session_id,
      JSON.stringify(quiz.map((q) => ({ word_id: q.word_id, choice: q.answer }))),
    ]);
    expect(wr.xp_total).toBe(quiz.length * 10 + 20);
    const sp = await rpc(U.C, "select public.ssong_start_speaking() r");
    const sr = await rpc(U.C, "select public.ssong_submit_speaking($1, $2::jsonb) r", [
      sp.session_id,
      JSON.stringify(sp.sentences.map((s: any) => ({ sentence_id: s.id, mode: "self", self_passed: true, attempts: 1 }))),
    ]);
    expect(sr.xp_total).toBe(10 * 5 + 20);
    expect(sr.capped).toBe(false);

    // U.S 는 말하기 상한(300)에 닿았지만 문장 만들기 XP 는 전부 받는다
    const sid = (
      await one(
        "insert into public.ssong_speaking_sessions (user_id, lang, level, purpose, track, items, status, created_at, submitted_at) values ($1,'en',0,'daily','daily','[]','submitted',now(),now()) returning id",
        [U.S],
      )
    ).id;
    await db.query(
      "insert into public.ssong_xp_events (user_id, speaking_session_id, kind, xp, created_at) values ($1,$2,'speaking',300,now())",
      [U.S, sid],
    );
    const { start: s, result } = await playSet(U.S);
    expect(s.today_build_xp).toBe(0);
    expect(result.xp_total).toBe(120);
    expect(result.capped).toBe(false);
    expect(await one("select public.ssong_speaking_xp_today($1, now()) x", [U.S])).toEqual({ x: 300 });
  });
});

describe("출석·랭킹·대시보드 반영", () => {
  it("문장 만들기 세트 완료 마감만으로 오늘 출석 (모두 틀려도, 상한으로 XP 0 이어도)", async () => {
    // U.T: 단어·말하기 없음. 모두 오답으로 한 세트 완료
    const s = await start(U.T); // 앞에서 만든 세트 이어하기
    await answerAll(U.T, s.session_id, Array(10).fill(false));
    const res = await finish(U.T, s.session_id);
    expect(res.completed).toBe(true);
    expect(res.xp_total).toBe(20);
    expect(await one("select * from public.ssong_streak($1, now())", [U.T])).toEqual({ streak: 1, attended_today: true });
    // U.C 의 마지막 세트는 XP 0 이었지만 출석
    expect((await one("select * from public.ssong_streak($1, now())", [U.C])).attended_today).toBe(true);
  });

  it("어제 문장 만들기 + 오늘 문장 만들기 = 연속 2일, 미마감 세트는 출석 아님", async () => {
    expect(await one("select * from public.ssong_streak($1, now())", [U.Y])).toEqual({ streak: 2, attended_today: true });
    expect(await one("select * from public.ssong_streak($1, now())", [U.V])).toEqual({ streak: 0, attended_today: false });
  });

  it("단어·말하기 출석은 그대로", async () => {
    expect(await one("select * from public.ssong_streak($1, now())", [U.W])).toEqual({ streak: 1, attended_today: true });
  });

  it("주간 랭킹·대시보드(오늘·주간 XP, 출석, 잔디 = 단어 + 말하기 + 문장 만들기)", async () => {
    const { result } = await playSet(U.R, [true, true, true, true, true, true, false, false, false, false]);
    expect(result.xp_total).toBe(80);
    const rank = await one("select public.ssong_weekly_ranking($1, now()) r", [U.R]);
    const me = rank.r.entries.find((e: any) => e.is_me);
    expect(me.xp).toBe(80);
    expect(me.streak).toBe(1);

    const d = await rpc(U.R, "select public.ssong_get_dashboard() r");
    expect(d.status).toBe("ok");
    expect(d.today_xp).toBe(80);
    expect(d.week_xp).toBe(80);
    expect(d.streak).toBe(1);
    expect(d.attended_today).toBe(true);
    expect(d.today_words).toBe(0);
    expect(d.grass.find((g: any) => g.date === d.today).count).toBe(10);
    // 응답 필드 모양 그대로 (뒤 마이그레이션은 필드를 더하기만 한다: M9-A review_due_sentences)
    expect(Object.keys(d).filter((k) => k !== "review_due_sentences").sort()).toEqual(
      [
        "attended_today",
        "grass",
        "grass_start",
        "learned_words",
        "lang",
        "levels",
        "review_due",
        "status",
        "streak",
        "today",
        "today_words",
        "today_xp",
        "week_xp",
      ].sort(),
    );

    // C: 단어 10개 + 말하기 10문장 + 문장 만들기 2세트(20문장) → 잔디 40
    //    XP = 문장 만들기 300(넣은 180 포함) + 단어 120 + 말하기 70
    const c = await rpc(U.C, "select public.ssong_get_dashboard() r");
    expect(c.grass.find((g: any) => g.date === c.today).count).toBe(40);
    expect(c.today_xp).toBe(300 + 120 + 70);

    // Q: 답한 3문장만 잔디에 (답하지 않고 마감된 문항은 세지 않음)
    const q = await rpc(U.Q, "select public.ssong_get_dashboard() r");
    expect(q.grass.find((g: any) => g.date === q.today).count).toBe(3);
  });
});

describe("기존 데이터·제약", () => {
  it("마이그레이션 전 XP 기록(단어·말하기)은 그대로", async () => {
    const after = await rows(
      "select id, user_id, session_id, speaking_session_id, kind, xp, created_at from public.ssong_xp_events where id = any($1::bigint[]) order by id",
      [xpBefore.map((x) => x.id)],
    );
    expect(after).toEqual(xpBefore);
    expect(xpBefore.map((x) => x.kind).sort()).toEqual(["correct", "set_bonus", "speaking", "speaking_bonus"]);
    expect(
      await count("select count(*) c from public.ssong_xp_events where id = any($1::bigint[]) and build_session_id is not null", [
        xpBefore.map((x) => x.id),
      ]),
    ).toBe(0);
  });

  it("XP 기록 제약: 세션 id 는 세 가지 중 정확히 하나, 문장 만들기 kind 는 문장 만들기 세션에만", async () => {
    const study = (await one("select id from public.ssong_study_sessions where user_id=$1 limit 1", [U.W])).id;
    const speaking = (await one("select id from public.ssong_speaking_sessions where user_id=$1 limit 1", [U.W])).id;
    const build = (await one("select id from public.ssong_build_sessions where user_id=$1 and status='submitted' limit 1", [U.A])).id;
    const ins = (sid: string | null, spk: string | null, bld: string | null, kind: string) =>
      db.query(
        "insert into public.ssong_xp_events (user_id, session_id, speaking_session_id, build_session_id, kind, xp) values ($1,$2,$3,$4,$5,1)",
        [U.W, sid, spk, bld, kind],
      );
    await expect(ins(null, null, null, "build")).rejects.toThrow();
    await expect(ins(study, null, build, "build")).rejects.toThrow();
    await expect(ins(null, speaking, build, "build")).rejects.toThrow();
    await expect(ins(study, null, null, "build")).rejects.toThrow();
    await expect(ins(null, speaking, null, "build_bonus")).rejects.toThrow();
    await expect(ins(null, null, build, "correct")).rejects.toThrow();
    await expect(ins(null, null, build, "speaking")).rejects.toThrow();
    await expect(ins(null, null, build, "build_bonus")).rejects.toThrow(/unique|duplicate/); // A 세션에 이미 있음
  });

  it("새 테이블 RLS 켜짐·정책, 내부 함수는 클라이언트 실행 불가", async () => {
    const rls = await rows(
      "select relname, relrowsecurity from pg_class where relname in ('ssong_build_sessions','ssong_build_results') order by relname",
    );
    expect(rls).toHaveLength(2);
    expect(rls.every((r) => r.relrowsecurity)).toBe(true);
    const policies = await rows(
      "select tablename, policyname, cmd from pg_policies where tablename in ('ssong_build_sessions','ssong_build_results') order by policyname",
    );
    expect(policies).toEqual([
      { tablename: "ssong_build_results", policyname: "ssong_build_results_select_own", cmd: "SELECT" },
    ]);
    const priv = async (fn: string, role: string) =>
      (await one(`select has_function_privilege($1, $2, 'execute') p`, [role, fn])).p as boolean;
    for (const fn of [
      "public.ssong_build_rules()",
      "public.ssong_build_tokens(text)",
      "public.ssong_build_shuffle(text[])",
      "public.ssong_build_xp_today(uuid, timestamptz)",
      "public.ssong_build_payload(uuid, boolean)",
      "public.ssong_build_answer_result(uuid, int, text)",
      "public.ssong_build_result(uuid, text)",
      "public.ssong_streak(uuid, timestamptz)",
    ]) {
      expect(await priv(fn, "authenticated"), fn).toBe(false);
      expect(await priv(fn, "anon"), fn).toBe(false);
    }
    for (const fn of [
      "public.ssong_start_build()",
      "public.ssong_answer_build(uuid, int, int[])",
      "public.ssong_finish_build(uuid)",
      "public.ssong_get_dashboard()",
    ]) {
      expect(await priv(fn, "authenticated"), fn).toBe(true);
      expect(await priv(fn, "anon"), fn).toBe(false);
    }
    // 20261221000000 에서 삭제한 ssong_build_quiz 는 더 이상 없다 (D-067)
    expect(await one("select to_regprocedure('public.ssong_build_quiz(uuid[])') r")).toEqual({ r: null });
    const tablePriv = async (t: string, role: string, p: string) =>
      (await one("select has_table_privilege($1, $2, $3) p", [role, t, p])).p as boolean;
    for (const p of ["select", "insert", "update", "delete"]) {
      expect(await tablePriv("public.ssong_build_sessions", "authenticated", p)).toBe(false);
      expect(await tablePriv("public.ssong_build_sessions", "anon", p)).toBe(false);
      expect(await tablePriv("public.ssong_build_results", "anon", p)).toBe(false);
      expect(await tablePriv("public.ssong_build_results", "authenticated", p)).toBe(p === "select");
    }
  });
});
