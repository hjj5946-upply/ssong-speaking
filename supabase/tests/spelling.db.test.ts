// M10-A 철자 쓰기 연습 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음)
// Supabase 흉내는 sentenceQuiz.db.test.ts 와 같다. 철자 쓰기(SP) 직전까지 적용 → 기존 사용자의 학습·문장 활동과
// 대시보드·출석 값을 만들어 두고 → SP 적용 → 같은 값인지 비교한다.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIG_DIR = join(__dirname, "..", "migrations");
const SP = "20261225000000_ssong_spelling.sql";

// 기대값은 콘텐츠 파일에서 계산한다 (콘텐츠를 더해도 숫자를 손으로 고치지 않게)
const CONTENT_DIR = join(__dirname, "..", "..", "content", "words", "en");
const CONTENT = readdirSync(CONTENT_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(CONTENT_DIR, f), "utf8")) as { level: number; words: { tracks: string[] }[] });
const trackCount = (level: number, track: string) =>
  CONTENT.find((c) => c.level === level)!.words.filter((w) => w.tracks.includes(track)).length;
const TOTAL_WORDS = CONTENT.reduce((n, c) => n + c.words.length, 0);

// A: 기본 흐름(daily Lv0), B: 다른 사용자, F: 트랙 단어 0개(business Lv1), T: 트랙 단어가 세트보다 많음(exam Lv2),
// G: 트랙 단어 일부(business Lv1 + 테스트 단어), L/M: 배운 단어 우선, V: vocab, C/D/E: 상한 경계, Y: 어제 XP,
// I: 다른 종류 XP 와 독립, K: 출석·대시보드, X: 이어하기·만료, J: 콘텐츠 없음(ja), N: 설정 없음,
// W: 기존 활동이 있는 사용자(대시보드·출석 불변), S: SRS 기록 불변, Q: 채점 정규화
const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  F: "23232323-0000-4000-8000-000000000003",
  T: "12121212-0000-4000-8000-000000000004",
  G: "24242424-0000-4000-8000-000000000005",
  L: "25252525-0000-4000-8000-000000000006",
  M: "26262626-0000-4000-8000-000000000007",
  V: "14141414-0000-4000-8000-000000000008",
  C: "cccccccc-0000-4000-8000-000000000009",
  D: "dddddddd-0000-4000-8000-000000000010",
  E: "eeeeeeee-0000-4000-8000-000000000011",
  Y: "15151515-0000-4000-8000-000000000012",
  I: "16161616-0000-4000-8000-000000000013",
  K: "18181818-0000-4000-8000-000000000014",
  X: "19191919-0000-4000-8000-000000000015",
  J: "20202020-0000-4000-8000-000000000016",
  N: "21212121-0000-4000-8000-000000000017",
  W: "22222222-0000-4000-8000-000000000018",
  S: "27272727-0000-4000-8000-000000000019",
  Q: "28282828-0000-4000-8000-000000000020",
} as const;

const SETTINGS: Partial<Record<keyof typeof U, [string, string, number]>> = {
  A: ["en", "daily", 0],
  B: ["en", "daily", 0],
  F: ["en", "business", 1],
  T: ["en", "exam", 2],
  G: ["en", "business", 1],
  L: ["en", "daily", 1],
  M: ["en", "travel", 2],
  V: ["en", "vocab", 3],
  C: ["en", "daily", 2],
  D: ["en", "daily", 2],
  E: ["en", "daily", 2],
  Y: ["en", "daily", 2],
  I: ["en", "daily", 3],
  K: ["en", "daily", 5],
  X: ["en", "daily", 4],
  J: ["ja", "daily", 0],
  W: ["en", "daily", 0],
  S: ["en", "daily", 0],
  Q: ["en", "daily", 1],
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
const start = (uid: string | null) => rpc(uid, "select public.ssong_start_spelling() r");
const answer = (uid: string | null, sid: string | null, ord: number | null, text: string | null) =>
  rpc(uid, "select public.ssong_answer_spelling($1, $2, $3) r", [sid, ord, text]);
const finish = (uid: string | null, sid: string | null) => rpc(uid, "select public.ssong_finish_spelling($1) r", [sid]);
const dashboard = (uid: string) => rpc(uid, "select public.ssong_get_dashboard() r");
const spellXpRows = (uid: string) =>
  rows(
    "select kind, xp from public.ssong_xp_events where user_id=$1 and kind in ('spell','spell_bonus') order by created_at, kind",
    [uid],
  );
const check = async (input: string | null, word: string) =>
  (await one("select public.ssong_spell_check($1, $2) ok", [input, word])).ok as boolean;

/** 세션에 저장된 문항(정답 포함, 슈퍼유저로 읽음) */
type StoredItem = { word_id: string; word: string; meaning: string };
const storedItems = async (sid: string) =>
  (await one("select items from public.ssong_spell_sessions where id=$1", [sid])).items as StoredItem[];
/** 틀린 철자: 마지막 글자를 다른 글자로 바꾼다 */
const misspell = (word: string) => word.slice(0, -1) + (word.endsWith("q") ? "z" : "q");

/** 세트 전체에 답한다. plan[i]: true = 정답, false = 오답, null = 답하지 않음 (기본 정답) */
async function answerAll(uid: string, sid: string, plan: (boolean | null)[] = []) {
  const items = await storedItems(sid);
  const out: any[] = [];
  for (const [i, item] of items.entries()) {
    const p = plan[i] === undefined ? true : plan[i];
    if (p === null) continue;
    out.push(await answer(uid, sid, i + 1, p ? item.word : misspell(item.word)));
  }
  return out;
}

async function playSet(uid: string, plan: (boolean | null)[] = []) {
  const s = await start(uid);
  expect(s.status).toBe("ok");
  await answerAll(uid, s.session_id, plan);
  return { start: s, result: await finish(uid, s.session_id) };
}

/** 오늘 이미 받은 철자 쓰기 XP 를 직접 넣는다 (마감된 빈 세션 + XP 기록, 슈퍼유저) */
async function addSpellXp(uid: string, at: string, xp: number) {
  const sid = (
    await one(
      "insert into public.ssong_spell_sessions (user_id, lang, level, purpose, track, items, status, completed, created_at, submitted_at) values ($1,'en',0,'daily','daily','[]','submitted',true,$2::timestamptz,$2::timestamptz) returning id",
      [uid, at],
    )
  ).id;
  await db.query(
    "insert into public.ssong_xp_events (user_id, spell_session_id, kind, xp, created_at) values ($1,$2,'spell',$3,$4::timestamptz)",
    [uid, sid, xp, at],
  );
}

const wordTracks = async (ids: string[]) =>
  rows("select word_id, array_agg(track order by track) tracks from public.ssong_word_tracks where word_id = any($1::uuid[]) group by word_id", [
    ids,
  ]);

/** 배운 단어 상태를 직접 만든다 (슈퍼유저). 고른 단어 id 를 돌려준다 */
async function learn(uid: string, level: number, track: string, n: number, box: number, exclude: string[] = []) {
  const ids = (
    await rows(
      "select w.id from public.ssong_words w where w.lang='en' and w.level=$1 and exists (select 1 from public.ssong_word_tracks t where t.word_id=w.id and t.track=$2) and w.id <> all($3::uuid[]) order by w.content_key limit $4",
      [level, track, exclude, n],
    )
  ).map((r) => r.id as string);
  for (const id of ids) {
    await db.query(
      "insert into public.ssong_user_words (user_id, word_id, box, due_at, last_answered_at) values ($1,$2,$3, now() + interval '3 days', now())",
      [uid, id, box],
    );
  }
  return ids;
}

let xpBefore: any[] = [];
let wBefore: { dashboard: any; streak: any } = { dashboard: null, streak: null };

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

  // W: 철자 쓰기 이전의 단어 세트 + 문장 만들기 + 문장 퀴즈 + 어제·그제 출석 → 마이그레이션 뒤에도 값이 그대로인지 확인
  for (const uid of [U.W, U.S]) {
    const w = await rpc(uid, "select public.ssong_start_session(10) r");
    const quiz = (await one("select quiz from public.ssong_study_sessions where id=$1", [w.session_id])).quiz as any[];
    await rpc(uid, "select public.ssong_submit_answers($1, $2::jsonb) r", [
      w.session_id,
      JSON.stringify(quiz.map((q, i) => ({ word_id: q.word_id, choice: i % 3 === 0 ? (q.answer + 1) % q.choices.length : q.answer }))),
    ]);
  }
  const b = await rpc(U.W, "select public.ssong_start_build() r");
  await rpc(U.W, "select public.ssong_finish_build($1) r", [b.session_id]);
  const q = await rpc(U.W, "select public.ssong_start_sentence_quiz() r");
  const qItems = (await one("select items from public.ssong_squiz_sessions where id=$1", [q.session_id])).items as any[];
  for (const [i, it] of qItems.entries()) await rpc(U.W, "select public.ssong_answer_sentence_quiz($1,$2,$3) r", [q.session_id, i + 1, it.answer]);
  await rpc(U.W, "select public.ssong_finish_sentence_quiz($1) r", [q.session_id]);
  // 지난 이틀 출석(단어 세트 보너스 기록을 과거로 옮긴 사본)
  const sess = (await one("select id from public.ssong_study_sessions where user_id=$1 limit 1", [U.W])).id;
  for (const d of [1, 2]) {
    const past = (
      await one(
        "insert into public.ssong_study_sessions (user_id, kind, word_ids, lang, level, purpose, created_at, submitted_at) values ($1,'new','{}','en',0,'daily', now() - make_interval(days => $2), now() - make_interval(days => $2)) returning id",
        [U.W, d],
      )
    ).id;
    await db.query(
      "insert into public.ssong_xp_events (user_id, session_id, kind, xp, created_at) values ($1,$2,'set_bonus',20, now() - make_interval(days => $3))",
      [U.W, past, d],
    );
  }
  expect(sess).toBeTruthy();
  wBefore = {
    dashboard: await dashboard(U.W),
    streak: await one("select * from public.ssong_streak($1, now())", [U.W]),
  };
  xpBefore = await rows(
    "select id, user_id, session_id, speaking_session_id, build_session_id, squiz_session_id, kind, xp, created_at from public.ssong_xp_events order by id",
  );

  await db.exec(sql(SP));
  for (const f of files.filter((f) => f > SP)) await db.exec(sql(f));
}, 120_000);

describe("규칙 값·채점 정규화", () => {
  it("규칙 값: 정답 10, 보너스 20, 하루 300, 세트 10, 입력 최대 64자", async () => {
    expect(await one("select * from public.ssong_spell_rules()")).toEqual({
      correct_xp: 10,
      bonus_xp: 20,
      daily_cap: 300,
      set_size: 10,
      max_input: 64,
    });
  });

  it("대소문자 무시, 앞뒤 공백(탭·줄바꿈 포함) 무시, 철자는 정확히 같아야 정답", async () => {
    expect(await check("apple", "apple")).toBe(true);
    expect(await check("APPLE", "apple")).toBe(true);
    expect(await check("Apple", "apple")).toBe(true);
    expect(await check("  apple  ", "apple")).toBe(true);
    expect(await check("\tapple\n", "apple")).toBe(true);
    expect(await check("apple", "Apple")).toBe(true);
    // 철자 오류·부분 일치·가운데 공백·덧붙은 글자는 오답 (부분 점수 없음)
    expect(await check("aple", "apple")).toBe(false);
    expect(await check("appel", "apple")).toBe(false);
    expect(await check("apples", "apple")).toBe(false);
    expect(await check("app", "apple")).toBe(false);
    expect(await check("ap ple", "apple")).toBe(false);
    expect(await check("apple.", "apple")).toBe(false);
    expect(await check("사과", "apple")).toBe(false);
  });

  it("빈 문자열·공백만·null 은 정답이 아니다", async () => {
    expect(await check("", "apple")).toBe(false);
    expect(await check("   ", "apple")).toBe(false);
    expect(await check(null, "apple")).toBe(false);
    expect((await one("select public.ssong_spell_normalize($1) n", ["  MiXeD \n"])).n).toBe("mixed");
  });
});

describe("시작 ssong_start_spelling", () => {
  it("10문항: 뜻과 글자 수만 내려 보내고 정답 단어는 없다 (키 집합), 모두 daily Lv0", async () => {
    const s = await start(U.A);
    expect(s.status).toBe("ok");
    expect(s.resumed).toBe(false);
    expect(s.filled_from_daily).toBe(false);
    expect(s.items).toHaveLength(10);
    expect(s.daily_cap).toBe(300);
    expect(s.today_spell_xp).toBe(0);
    expect(Object.keys(s).sort()).toEqual(
      ["daily_cap", "filled_from_daily", "items", "lang", "level", "purpose", "resumed", "session_id", "status", "today_spell_xp", "track"].sort(),
    );
    expect(JSON.stringify(s)).not.toMatch(/user_id|word_id|"word"/);
    const stored = await storedItems(s.session_id);
    for (const [i, item] of s.items.entries()) {
      const st = stored[i]!;
      expect(Object.keys(item).sort()).toEqual(["answered", "length", "meaning", "ord"]);
      expect(item).toEqual({ ord: i + 1, meaning: st.meaning, length: st.word.length, answered: false });
      // 응답 어디에도 정답 단어가 값으로 들어 있지 않다
      const values = JSON.stringify(s.items.map((x: any) => [x.meaning, x.length]));
      expect(values).not.toContain(`"${st.word}"`);
    }
    const ids = stored.map((i) => i.word_id);
    expect(new Set(ids).size).toBe(10);
    expect((await wordTracks(ids)).every((t) => t.tracks.includes("daily"))).toBe(true);
    expect(await count("select count(*) c from public.ssong_words where id = any($1::uuid[]) and level=0 and lang='en'", [ids])).toBe(10);
    // 뜻·단어는 콘텐츠 그대로
    for (const st of stored) {
      expect(await count("select count(*) c from public.ssong_words where id=$1 and word=$2 and meaning_ko=$3", [st.word_id, st.word, st.meaning])).toBe(1);
    }
  });

  it("트랙 단어가 없으면 같은 레벨 daily 로 채운다 (business Lv1)", async () => {
    expect(trackCount(1, "business")).toBe(0);
    const s = await start(U.F);
    expect([s.status, s.filled_from_daily, s.items.length, s.track]).toEqual(["ok", true, 10, "business"]);
    const ids = (await storedItems(s.session_id)).map((i) => i.word_id);
    expect((await wordTracks(ids)).every((t) => t.tracks.includes("daily"))).toBe(true);
    expect(await count("select count(*) c from public.ssong_words where id = any($1::uuid[]) and level=1", [ids])).toBe(10);
  });

  it("트랙 단어가 세트보다 많으면 트랙 안에서만 낸다 (exam Lv2)", async () => {
    expect(trackCount(2, "exam")).toBeGreaterThanOrEqual(10);
    const s = await start(U.T);
    expect([s.status, s.filled_from_daily, s.items.length]).toEqual(["ok", false, 10]);
    const ids = (await storedItems(s.session_id)).map((i) => i.word_id);
    expect((await wordTracks(ids)).filter((t) => t.tracks.includes("exam"))).toHaveLength(10);
    expect(await count("select count(*) c from public.ssong_words where id = any($1::uuid[]) and level=2", [ids])).toBe(10);
  });

  it("트랙 단어가 세트보다 적으면 트랙 전부 + daily 로 채운다 (테스트 단어로 만든 business Lv1)", async () => {
    const partial = 4;
    const made: string[] = [];
    for (let i = 0; i < partial; i += 1) {
      const id = (
        await one(
          "insert into public.ssong_words (content_key, lang, level, word, meaning_ko, example, example_ko) values ($1,'en',1,$2,$3,'x','x') returning id",
          [`test-partial-${i}`, `zzword${"q".repeat(i + 1)}`, `테스트 뜻 ${i}`],
        )
      ).id as string;
      await db.query("insert into public.ssong_word_tracks (word_id, track) values ($1,'business')", [id]);
      made.push(id);
    }
    try {
      const s = await start(U.G);
      expect([s.status, s.filled_from_daily, s.items.length]).toEqual(["ok", true, 10]);
      const ids = (await storedItems(s.session_id)).map((i) => i.word_id);
      // 트랙 단어가 먼저, 그다음 daily 보충
      expect(new Set(ids.slice(0, partial))).toEqual(new Set(made));
      const rest = await wordTracks(ids.slice(partial));
      expect(rest.every((t) => t.tracks.includes("daily"))).toBe(true);
    } finally {
      await db.query("delete from public.ssong_spell_sessions where user_id=$1", [U.G]);
      await db.query("delete from public.ssong_words where id = any($1::uuid[])", [made]);
    }
  });

  it("vocab 은 트랙 필터 없이 레벨 전체, 채우지 않음", async () => {
    const s = await start(U.V);
    expect([s.status, s.filled_from_daily, s.track, s.items.length]).toEqual(["ok", false, null, 10]);
  });

  it("배운 단어 우선: 상자가 낮은 순으로 먼저, 다른 레벨·트랙의 배운 단어는 고르지 않는다", async () => {
    // L(daily Lv1): 상자 4 다섯 개, 상자 2 세 개, 상자 0 네 개 → 0 네 개 + 2 세 개 + 4 중 세 개
    const box4 = await learn(U.L, 1, "daily", 5, 4);
    const box2 = await learn(U.L, 1, "daily", 3, 2, box4);
    const box0 = await learn(U.L, 1, "daily", 4, 0, [...box4, ...box2]);
    const other = await learn(U.L, 2, "daily", 5, 0); // 다른 레벨: 나오면 안 된다
    const s = await start(U.L);
    const ids = (await storedItems(s.session_id)).map((i) => i.word_id);
    expect(new Set(ids.slice(0, 4))).toEqual(new Set(box0));
    expect(new Set(ids.slice(4, 7))).toEqual(new Set(box2));
    expect(ids.slice(7).every((id) => box4.includes(id))).toBe(true);
    expect(ids.some((id) => other.includes(id))).toBe(false);
    await finish(U.L, s.session_id);
  });

  it("배운 단어가 모자라면 설정 레벨·트랙의 안 배운 단어로 채운다 (travel Lv2, 배운 3개)", async () => {
    const learned = await learn(U.M, 2, "travel", 3, 1);
    const s = await start(U.M);
    expect([s.status, s.filled_from_daily, s.items.length]).toEqual(["ok", false, 10]);
    const ids = (await storedItems(s.session_id)).map((i) => i.word_id);
    expect(new Set(ids.slice(0, 3))).toEqual(new Set(learned));
    expect(ids.slice(3).some((id) => learned.includes(id))).toBe(false);
    expect(await count("select count(*) c from public.ssong_user_words where user_id=$1 and word_id = any($2::uuid[])", [U.M, ids.slice(3)])).toBe(0);
    expect((await wordTracks(ids)).every((t) => t.tracks.includes("travel"))).toBe(true);
  });

  it("이어하기: 12시간 안의 미마감 세트, 답한 문항만 정답 단어를 담는다", async () => {
    const s = await start(U.X);
    const items = await storedItems(s.session_id);
    await answer(U.X, s.session_id, 1, items[0]!.word);
    await answer(U.X, s.session_id, 2, misspell(items[1]!.word));
    const again = await start(U.X);
    expect([again.resumed, again.session_id]).toEqual([true, s.session_id]);
    expect(again.items[0]).toEqual({ ord: 1, meaning: items[0]!.meaning, length: items[0]!.word.length, answered: true, correct: true, word: items[0]!.word });
    expect(again.items[1]).toMatchObject({ answered: true, correct: false, word: items[1]!.word });
    for (const item of again.items.slice(2)) expect(item).not.toHaveProperty("word");
  });

  it("설정을 바꾸면 이어하지 않는다, 12시간이 지난 세트는 이어하지 않고 답변도 expired", async () => {
    const r = await start(U.X);
    expect(r.resumed).toBe(true);
    await db.query("update public.ssong_user_settings set updated_at = now() where user_id=$1", [U.X]);
    const fresh = await start(U.X);
    expect(fresh.resumed).toBe(false);
    await db.query("update public.ssong_spell_sessions set created_at = now() - interval '13 hours' where id = any($1::uuid[])", [
      [r.session_id, fresh.session_id],
    ]);
    await db.query("update public.ssong_user_settings set updated_at = now() - interval '1 day' where user_id=$1", [U.X]);
    const word = (await storedItems(fresh.session_id))[0]!.word;
    expect(await answer(U.X, fresh.session_id, 1, word)).toEqual({ status: "expired" });
    expect(await count("select count(*) c from public.ssong_spell_results where session_id=$1", [fresh.session_id])).toBe(0);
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

describe("답변 ssong_answer_spelling", () => {
  let sid = "";
  let items: StoredItem[] = [];
  beforeAll(async () => {
    const s = await start(U.Q);
    sid = s.session_id;
    items = await storedItems(sid);
  });

  it("대소문자·앞뒤 공백을 무시해 정답, 답한 뒤에만 정답 단어·뜻을 준다 (입력은 돌려주지 않는다)", async () => {
    const w = items[0]!.word;
    const r = await answer(U.Q, sid, 1, `  ${w.toUpperCase()}\t`);
    expect(r).toEqual({ status: "ok", session_id: sid, ord: 1, correct: true, word: w, meaning: items[0]!.meaning });
    const r2 = await answer(U.Q, sid, 2, misspell(items[1]!.word));
    expect([r2.status, r2.correct, r2.word]).toEqual(["ok", false, items[1]!.word]);
    expect(Object.keys(r2).sort()).toEqual(["correct", "meaning", "ord", "session_id", "status", "word"]);
  });

  it("빈 입력·공백만·null·너무 긴 입력·범위 밖 번호는 invalid_input 이고 아무것도 저장하지 않는다", async () => {
    for (const bad of ["", "   ", "\n", null, "a".repeat(65)]) {
      expect(await answer(U.Q, sid, 3, bad)).toEqual({ status: "invalid_input" });
    }
    expect(await answer(U.Q, sid, 0, "x")).toEqual({ status: "invalid_input" });
    expect(await answer(U.Q, sid, 11, "x")).toEqual({ status: "invalid_input" });
    expect(await answer(U.Q, sid, null, "x")).toEqual({ status: "invalid_input" });
    expect(await count("select count(*) c from public.ssong_spell_results where session_id=$1 and ord=3", [sid])).toBe(0);
    // 64자까지는 받는다(오답으로 채점)
    const r = await answer(U.Q, sid, 3, "a".repeat(64));
    expect([r.status, r.correct]).toEqual(["ok", false]);
  });

  it("문항당 한 번만: 다시 답해도(정답이어도) 첫 결과 그대로", async () => {
    const again = await answer(U.Q, sid, 2, items[1]!.word);
    expect([again.status, again.correct]).toEqual(["already_answered", false]);
    expect(await count("select count(*) c from public.ssong_spell_results where session_id=$1 and ord=2", [sid])).toBe(1);
  });

  it("입력한 글자는 어디에도 저장하지 않는다 (결과 테이블에 입력 열이 없다)", async () => {
    const cols = (
      await rows("select column_name from information_schema.columns where table_schema='public' and table_name='ssong_spell_results' order by ordinal_position")
    ).map((r) => r.column_name);
    expect(cols).toEqual(["session_id", "ord", "word_id", "user_id", "answered", "correct", "answered_at", "created_at"]);
    const sessCols = (
      await rows("select column_name from information_schema.columns where table_schema='public' and table_name='ssong_spell_sessions'")
    ).map((r) => r.column_name);
    expect(sessCols).not.toContain("input");
    // 세션의 문항 데이터도 시작 때와 같다 (입력이 섞여 들어가지 않는다)
    expect(await storedItems(sid)).toEqual(items);
  });

  it("다른 사람의 세션은 답·마감할 수 없다 (not_found)", async () => {
    expect(await answer(U.B, sid, 4, items[3]!.word)).toEqual({ status: "not_found" });
    expect(await finish(U.B, sid)).toEqual({ status: "not_found" });
    expect(await answer(U.Q, null, 4, "x")).toEqual({ status: "not_found" });
    expect(await answer(null, sid, 4, "x")).toEqual({ status: "not_authenticated" });
  });

  it("마감 뒤 남은 문항은 finished, 답한 문항은 already_answered", async () => {
    await finish(U.Q, sid);
    expect(await answer(U.Q, sid, 5, items[4]!.word)).toEqual({ status: "finished" });
    expect((await answer(U.Q, sid, 1, "x")).status).toBe("already_answered");
  });
});

describe("마감 ssong_finish_spelling", () => {
  it("XP: 정답 10 × 개수 + 완료 보너스 20, 결과 목록(정답 단어와 뜻으로 복기)", async () => {
    const plan = [true, true, true, false, true, true, false, true, true, true];
    const { start: s, result: r } = await playSet(U.A, plan);
    const stored = await storedItems(s.session_id);
    expect(r).toMatchObject({
      status: "ok",
      total: 10,
      correct: 8,
      answered: 10,
      completed: true,
      xp_word: 80,
      xp_bonus: 20,
      xp_total: 100,
      xp_full: 100,
      capped: false,
      daily_cap: 300,
      today_spell_xp: 100,
    });
    expect(r.results).toHaveLength(10);
    for (const [i, item] of r.results.entries()) {
      expect(item).toEqual({ ord: i + 1, word: stored[i]!.word, meaning: stored[i]!.meaning, answered: true, correct: plan[i] });
    }
    expect(JSON.stringify(r)).not.toContain("user_id");
  });

  it("재마감은 멱등: 저장된 결과 그대로, XP 중복 없음", async () => {
    const sid = (await one("select id from public.ssong_spell_sessions where user_id=$1 and status='submitted' order by created_at desc limit 1", [U.A])).id;
    const before = await spellXpRows(U.A);
    const again = await finish(U.A, sid);
    expect([again.status, again.xp_total]).toEqual(["already_finished", 100]);
    expect(await spellXpRows(U.A)).toEqual(before);
  });

  it("답하지 않은 문항은 오답, 모두 답하지 않았으면 보너스 없음", async () => {
    const { result: r } = await playSet(U.V, [true, true, null, true, null, true, true, true, true, true]);
    expect([r.correct, r.answered, r.completed, r.xp_word, r.xp_bonus]).toEqual([8, 8, false, 80, 0]);
    expect(r.results.filter((x: any) => !x.answered).every((x: any) => !x.correct)).toBe(true);
  });
});

describe("하루 철자 쓰기 XP 상한 300 (KST, 보너스 먼저, 별도 버킷)", () => {
  const now = () => new Date().toISOString();

  it("오늘 180 + 만점 세트(120) = 정확히 300 → 그 뒤 세트는 XP 0·행 없음", async () => {
    await addSpellXp(U.C, now(), 180);
    const { result: r } = await playSet(U.C);
    expect([r.xp_word, r.xp_bonus, r.capped, r.today_spell_xp]).toEqual([100, 20, false, 300]);
    const { result: r2 } = await playSet(U.C);
    expect([r2.xp_word, r2.xp_bonus, r2.xp_total, r2.xp_full, r2.capped]).toEqual([0, 0, 0, 120, true]);
    expect(await count("select count(*) c from public.ssong_xp_events where spell_session_id=$1", [r2.session_id])).toBe(0);
  });

  it("오늘 181 + 만점 세트: 보너스 20 먼저, 정답 XP 99", async () => {
    await addSpellXp(U.D, now(), 181);
    const { result: r } = await playSet(U.D);
    expect([r.xp_word, r.xp_bonus, r.capped]).toEqual([99, 20, true]);
  });

  it("오늘 299: 남은 1은 보너스로, 정답 XP 0 (행 없음)", async () => {
    await addSpellXp(U.E, now(), 299);
    const { result: r } = await playSet(U.E);
    expect([r.xp_word, r.xp_bonus]).toEqual([0, 1]);
    expect(await count("select count(*) c from public.ssong_xp_events where spell_session_id=$1 and kind='spell'", [r.session_id])).toBe(0);
  });

  it("어제(KST) 받은 XP 는 오늘 상한에 들어가지 않는다", async () => {
    await addSpellXp(U.Y, new Date(Date.now() - 86400e3).toISOString(), 300);
    const { result: r } = await playSet(U.Y);
    expect([r.xp_total, r.capped]).toEqual([120, false]);
  });

  it("말하기·문장 만들기·문장 퀴즈 XP 와 상한은 서로 독립", async () => {
    const b = (
      await one(
        "insert into public.ssong_build_sessions (user_id, lang, level, purpose, track, items, status, completed, submitted_at) values ($1,'en',3,'daily','daily','[]','submitted',true,now()) returning id",
        [U.I],
      )
    ).id;
    await db.query("insert into public.ssong_xp_events (user_id, build_session_id, kind, xp) values ($1,$2,'build',300)", [U.I, b]);
    const q = (
      await one(
        "insert into public.ssong_squiz_sessions (user_id, kind, lang, level, purpose, track, items, status, completed, submitted_at) values ($1,'quiz','en',3,'daily','daily','[]','submitted',true,now()) returning id",
        [U.I],
      )
    ).id;
    await db.query("insert into public.ssong_xp_events (user_id, squiz_session_id, kind, xp) values ($1,$2,'squiz',300)", [U.I, q]);
    const { result: r } = await playSet(U.I);
    expect([r.xp_total, r.capped, r.today_spell_xp]).toEqual([120, false, 120]);
    // 철자 쓰기 XP 는 다른 버킷에 들어가지 않는다
    expect((await one("select public.ssong_build_xp_today($1, now()) x", [U.I])).x).toBe(300);
    expect((await one("select public.ssong_squiz_xp_today($1, now()) x", [U.I])).x).toBe(300);
    expect((await one("select public.ssong_speaking_xp_today($1, now()) x", [U.I])).x).toBe(0);
  });
});

describe("출석·대시보드", () => {
  it("철자 쓰기 세트 완료 마감만으로 오늘 출석, 미완료 마감은 출석 아님 (XP 0 이어도 출석)", async () => {
    let d = await dashboard(U.K);
    expect([d.streak, d.attended_today]).toEqual([0, false]);
    await playSet(U.K, [true, ...Array(9).fill(null)]);
    d = await dashboard(U.K);
    expect(d.attended_today).toBe(false);
    await playSet(U.K, Array(10).fill(false));
    d = await dashboard(U.K);
    expect([d.streak, d.attended_today]).toEqual([1, true]);
  });

  it("대시보드: 응답 키 그대로, 잔디·오늘 XP 에 철자 쓰기 포함, 단어 학습 수·복습 대기는 그대로", async () => {
    const d = await dashboard(U.K);
    expect(Object.keys(d).sort()).toEqual(
      [
        "status",
        "lang",
        "today",
        "today_words",
        "review_due",
        "review_due_sentences",
        "learned_words",
        "levels",
        "grass_start",
        "grass",
        "today_xp",
        "week_xp",
        "streak",
        "attended_today",
      ].sort(),
    );
    expect(JSON.stringify(d)).not.toContain("user_id");
    // K: 두 세트, 첫 세트는 1문항만 답함 → 답한 서로 다른 단어 수 (두 세트가 겹칠 수 있으므로 직접 센다)
    const answered = await count("select count(distinct word_id) c from public.ssong_spell_results where user_id=$1 and answered", [U.K]);
    const todayCell = d.grass.find((g: any) => g.date === d.today);
    expect(todayCell.count).toBe(answered);
    expect(d.today_xp).toBe(10 + 20);
    expect([d.today_words, d.review_due, d.review_due_sentences, d.learned_words]).toEqual([0, 0, 0, 0]);
  });

  it("기존 사용자: 마이그레이션 전후 대시보드·연속 출석 값이 같다", async () => {
    expect(await dashboard(U.W)).toEqual(wBefore.dashboard);
    expect(await one("select * from public.ssong_streak($1, now())", [U.W])).toEqual(wBefore.streak);
    expect(wBefore.streak).toEqual({ streak: 3, attended_today: true });
  });

  it("오늘의 학습 체크리스트는 철자 쓰기를 세지 않는다 (함수 불변)", async () => {
    const before = await rpc(U.S, "select public.ssong_get_today_progress() r");
    await playSet(U.S);
    const after = await rpc(U.S, "select public.ssong_get_today_progress() r");
    expect(after).toEqual(before);
    expect(after.total).toBe(4);
  });
});

describe("SRS 기록 불변", () => {
  it("철자 쓰기는 단어 복습 상태·학습 기록·문장 복습을 바꾸지 않는다", async () => {
    const snap = async () => ({
      words: await rows("select word_id, box, due_at, correct_count, wrong_count, last_answered_at from public.ssong_user_words where user_id=$1 order by word_id", [U.S]),
      logs: await count("select count(*) c from public.ssong_study_logs where user_id=$1", [U.S]),
      sessions: await count("select count(*) c from public.ssong_study_sessions where user_id=$1", [U.S]),
      sentences: await count("select count(*) c from public.ssong_user_sentences where user_id=$1", [U.S]),
    });
    const before = await snap();
    expect(before.words.length).toBeGreaterThan(0);
    // 배운 단어(상자 있음)가 출제되도록 Lv0 daily, 일부는 틀린 철자로
    const { start: s } = await playSet(U.S, [false, true, false, true, false, true, false, true, false, true]);
    const ids = (await storedItems(s.session_id)).map((i) => i.word_id);
    expect(ids.filter((id) => before.words.some((w: any) => w.word_id === id)).length).toBeGreaterThan(0);
    expect(await snap()).toEqual(before);
  });
});

describe("권한·기존 데이터·제약", () => {
  it("새 테이블: RLS 켜짐, 정책 없음, 클라이언트(authenticated·anon) 직접 접근 불가", async () => {
    const tables = ["ssong_spell_sessions", "ssong_spell_results"];
    const rls = await rows("select relname, relrowsecurity from pg_class where relname = any($1::text[]) order by relname", [tables]);
    expect(rls).toHaveLength(2);
    expect(rls.every((r) => r.relrowsecurity)).toBe(true);
    expect(await count("select count(*) c from pg_policies where tablename = any($1::text[])", [tables])).toBe(0);
    for (const t of tables) {
      for (const role of ["authenticated", "anon"]) {
        for (const p of ["select", "insert", "update", "delete"]) {
          expect((await one("select has_table_privilege($1, $2, $3) p", [role, `public.${t}`, p])).p, `${role} ${p} ${t}`).toBe(false);
        }
        await expect(as(U.A, `select * from public.${t}`, [], role)).rejects.toThrow(/permission denied/);
      }
    }
  });

  it("내부 함수는 클라이언트 실행 불가, RPC 는 authenticated 만 (anon 불가)", async () => {
    const priv = async (fn: string, role: string) =>
      (await one("select has_function_privilege($1, $2, 'execute') p", [role, fn])).p as boolean;
    for (const fn of [
      "public.ssong_spell_rules()",
      "public.ssong_spell_normalize(text)",
      "public.ssong_spell_check(text, text)",
      "public.ssong_spell_xp_today(uuid, timestamptz)",
      "public.ssong_spell_pick(uuid, text, int, text, uuid[], int)",
      "public.ssong_spell_payload(uuid, boolean)",
      "public.ssong_spell_answer_result(uuid, int, text)",
      "public.ssong_spell_result(uuid, text)",
      "public.ssong_streak(uuid, timestamptz)",
    ]) {
      expect(await priv(fn, "authenticated"), fn).toBe(false);
      expect(await priv(fn, "anon"), fn).toBe(false);
    }
    for (const fn of [
      "public.ssong_start_spelling()",
      "public.ssong_answer_spelling(uuid, int, text)",
      "public.ssong_finish_spelling(uuid)",
      "public.ssong_get_dashboard()",
    ]) {
      expect(await priv(fn, "authenticated"), fn).toBe(true);
      expect(await priv(fn, "anon"), fn).toBe(false);
    }
    await expect(as(null, "select public.ssong_start_spelling()", [], "anon")).rejects.toThrow(/permission denied/);
    await expect(as(null, "select public.ssong_answer_spelling(null, 1, 'x')", [], "anon")).rejects.toThrow(/permission denied/);
    await expect(as(null, "select public.ssong_finish_spelling(null)", [], "anon")).rejects.toThrow(/permission denied/);
    // 새 RPC·내부 함수는 모두 search_path = '', 데이터를 읽는 것은 SECURITY DEFINER
    const defs = await rows(
      "select proname, prosecdef, proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and proname like 'ssong\\_%spell%'",
    );
    expect(defs.map((d) => d.proname).sort()).toEqual(
      [
        "ssong_answer_spelling",
        "ssong_finish_spelling",
        "ssong_spell_answer_result",
        "ssong_spell_check",
        "ssong_spell_normalize",
        "ssong_spell_payload",
        "ssong_spell_pick",
        "ssong_spell_result",
        "ssong_spell_rules",
        "ssong_spell_xp_today",
        "ssong_start_spelling",
      ].sort(),
    );
    for (const d of defs) {
      expect(d.proconfig, d.proname).toEqual(['search_path=""']);
      if (!["ssong_spell_rules", "ssong_spell_normalize", "ssong_spell_check"].includes(d.proname)) {
        expect(d.prosecdef, d.proname).toBe(true);
      }
    }
  });

  it("마이그레이션 전 XP 기록(단어·문장 만들기·문장 퀴즈)은 그대로", async () => {
    const after = await rows(
      "select id, user_id, session_id, speaking_session_id, build_session_id, squiz_session_id, kind, xp, created_at from public.ssong_xp_events where id = any($1::bigint[]) order by id",
      [xpBefore.map((x) => x.id)],
    );
    expect(after).toEqual(xpBefore);
    expect(await count("select count(*) c from public.ssong_xp_events where id = any($1::bigint[]) and spell_session_id is not null", [xpBefore.map((x) => x.id)])).toBe(0);
  });

  it("XP 기록 제약: 세션 id 는 다섯 가지 중 정확히 하나, 철자 kind 는 철자 세션에만, 세션·종류별 1행", async () => {
    const study = (await one("select id from public.ssong_study_sessions where user_id=$1 limit 1", [U.W])).id;
    const squiz = (await one("select id from public.ssong_squiz_sessions where user_id=$1 limit 1", [U.W])).id;
    const spell = (
      await one("select e.spell_session_id id from public.ssong_xp_events e where e.user_id=$1 and e.kind='spell_bonus' limit 1", [U.A])
    ).id;
    const ins = (sid: string | null, sq: string | null, sp: string | null, kind: string) =>
      db.query(
        "insert into public.ssong_xp_events (user_id, session_id, squiz_session_id, spell_session_id, kind, xp) values ($1,$2,$3,$4,$5,1)",
        [U.W, sid, sq, sp, kind],
      );
    await expect(ins(null, null, null, "spell")).rejects.toThrow();
    await expect(ins(study, null, spell, "spell")).rejects.toThrow();
    await expect(ins(null, squiz, spell, "spell")).rejects.toThrow();
    await expect(ins(study, null, null, "spell")).rejects.toThrow();
    await expect(ins(null, squiz, null, "spell_bonus")).rejects.toThrow();
    await expect(ins(null, null, spell, "correct")).rejects.toThrow();
    await expect(ins(null, null, spell, "squiz")).rejects.toThrow();
    await expect(ins(null, null, spell, "spell_bonus")).rejects.toThrow(/unique|duplicate/);
  });

  it("콘텐츠 수는 그대로 (단어 시드를 바꾸지 않음)", async () => {
    expect(await count("select count(*) c from public.ssong_words where content_key not like 'test-%'")).toBe(TOTAL_WORDS);
  });

  it("마이그레이션은 ssong_ 객체만 건드리고 지우는 문장이 없다", () => {
    const text = sql(SP)
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");
    for (const m of text.matchAll(/\b(alter|drop)\s+(table|function|constraint|policy)\s+(?:if exists\s+)?([\w.]+)/gi)) {
      if (m[2]!.toLowerCase() === "constraint") expect(m[3], m[0]).toMatch(/^ssong_/);
      else expect(m[3], m[0]).toMatch(/^(public\.)?ssong_/);
    }
    for (const m of text.matchAll(/\b(?:create|create or replace)\s+(?:table|function|index)\s+([\w.]+)/gi)) {
      expect(m[1], m[0]).toMatch(/^(public\.)?ssong_/);
    }
    expect(text).not.toMatch(/\btruncate\b|\bdelete\s+from\b|\bupdate\s+public\.(?!ssong_spell_sessions)|\bdrop\s+(table|function|policy|schema)\b/i);
  });
});
