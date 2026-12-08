// M9-B-2 "오늘의 학습" 체크리스트 RPC 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음)
// Supabase 흉내는 sentenceQuiz.db.test.ts 와 같다. 마이그레이션 전부를 순서대로 적용한 뒤 새 RPC 만 확인한다.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIG_DIR = join(__dirname, "..", "migrations");
const TP = "20261224000000_ssong_today_progress.sql";

// KST "오늘 0시" SQL 식. 경계 시험에 쓴다 (이 식에서 1초를 빼면 어제 23:59:59 KST)
const T0 = "(date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')";
const YESTERDAY_END = "(" + T0 + " - interval '1 second')";

// A: 아무 기록 없음 → 실제 새 단어 흐름, B: 복습 대상만 있음, C: 복습 대상 + 오늘 단어 복습 마감,
// D: 새 단어 세트 마감 → 실제 문장 만들기 흐름, E: 문장 퀴즈 마감, F: 문장 복습 마감(퀴즈와 구분),
// G: 말하기 마감, H: 문장 만들기 마감, I: 자정 경계, J: 네 항목 모두, K: 실제 문장 퀴즈 흐름,
// M: 다른 언어(ja) 설정, N: 설정 없음, P: 프로필 없음
const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  C: "cccccccc-0000-4000-8000-000000000003",
  D: "dddddddd-0000-4000-8000-000000000004",
  E: "eeeeeeee-0000-4000-8000-000000000005",
  F: "11111111-0000-4000-8000-000000000006",
  G: "22222222-0000-4000-8000-000000000007",
  H: "33333333-0000-4000-8000-000000000008",
  I: "44444444-0000-4000-8000-000000000009",
  J: "55555555-0000-4000-8000-000000000010",
  K: "66666666-0000-4000-8000-000000000011",
  M: "77777777-0000-4000-8000-000000000012",
  N: "88888888-0000-4000-8000-000000000013",
  P: "99999999-0000-4000-8000-000000000014",
} as const;

const SETTINGS: Partial<Record<keyof typeof U, [string, string, number]>> = {
  A: ["en", "daily", 0],
  B: ["en", "daily", 0],
  C: ["en", "daily", 1],
  D: ["en", "daily", 0],
  E: ["en", "daily", 0],
  F: ["en", "daily", 0],
  G: ["en", "daily", 0],
  H: ["en", "daily", 0],
  I: ["en", "daily", 0],
  J: ["en", "daily", 0],
  K: ["en", "daily", 0],
  M: ["ja", "daily", 0],
  P: ["en", "daily", 0],
};

const db = new PGlite();
const sql = (file: string) => readFileSync(join(MIG_DIR, file), "utf8");
const rows = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
const one = async (q: string, p: unknown[] = []) => (await rows(q, p))[0];
const count = async (q: string, p: unknown[] = []) => Number((await one(q, p)).c);

async function as(uid: string | null, q: string, p: unknown[] = [], role = "authenticated") {
  await db.exec("set role " + role);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? ""]);
  try {
    return (await db.query<any>(q, p)).rows;
  } finally {
    await db.exec("reset role");
  }
}
const rpc = async (uid: string | null, q: string, p: unknown[] = []) => (await as(uid, q, p))[0].r;
const progress = (uid: string | null) => rpc(uid, "select public.ssong_get_today_progress() r");

/** 항목별 완료 여부를 { review, new_words, sentence_quiz, speak_build } 로 */
const flags = async (uid: string) => {
  const r = await progress(uid);
  expect(r.status).toBe("ok");
  return Object.fromEntries((r.items as any[]).map((i) => [i.key, i.done])) as Record<string, boolean>;
};

// ---- 기록을 직접 넣는 도우미 (슈퍼유저). at 은 SQL 시각 식 ----

/** 마감한 단어 세트 (kind = 'new' | 'review') */
const addWordSet = (uid: string, kind: "new" | "review", at = T0) =>
  db.query(
    "insert into public.ssong_study_sessions (user_id, kind, word_ids, lang, level, purpose, created_at, submitted_at)" +
      " values ($1, $2, '{}'::uuid[], 'en', 0, 'daily', " + at + ", " + at + ")",
    [uid, kind],
  );

/** 시작만 하고 마감하지 않은 단어 세트 */
const addOpenWordSet = (uid: string, kind: "new" | "review") =>
  db.query(
    "insert into public.ssong_study_sessions (user_id, kind, word_ids, lang, level, purpose, created_at)" +
      " values ($1, $2, '{}'::uuid[], 'en', 0, 'daily', " + T0 + ")",
    [uid, kind],
  );

/** 마감한 문장 세트 (kind = 'quiz' | 'review') */
const addSquizSet = (uid: string, kind: "quiz" | "review", at = T0) =>
  db.query(
    "insert into public.ssong_squiz_sessions" +
      " (user_id, kind, lang, level, purpose, track, items, status, completed, created_at, submitted_at)" +
      " values ($1, $2, 'en', 0, 'daily', 'daily', '[]', 'submitted', true, " + at + ", " + at + ")",
    [uid, kind],
  );

/** 마감한 말하기 세트 */
const addSpeakingSet = (uid: string, at = T0) =>
  db.query(
    "insert into public.ssong_speaking_sessions (user_id, lang, level, purpose, track, items, status, created_at, submitted_at)" +
      " values ($1, 'en', 0, 'daily', 'daily', '[]', 'submitted', " + at + ", " + at + ")",
    [uid],
  );

/** 마감한 문장 만들기 세트 */
const addBuildSet = (uid: string, at = T0) =>
  db.query(
    "insert into public.ssong_build_sessions" +
      " (user_id, lang, level, purpose, track, items, status, completed, created_at, submitted_at)" +
      " values ($1, 'en', 0, 'daily', 'daily', '[]', 'submitted', true, " + at + ", " + at + ")",
    [uid],
  );

/** 복습 대기 중인 단어 n개 */
const addDueWords = (uid: string, n: number, lang = "en") =>
  db.query(
    "insert into public.ssong_user_words (user_id, word_id, box, due_at, last_answered_at)" +
      " select $1, w.id, 1, now() - interval '1 hour', now() - interval '1 day'" +
      " from public.ssong_words w where w.lang = $3 order by w.content_key limit $2",
    [uid, n, lang],
  );

/** 복습 대기 중인 문장 n개 */
const addDueSentences = (uid: string, n: number) =>
  db.query(
    "insert into public.ssong_user_sentences (user_id, sentence_id, box, due_at, last_answered_at)" +
      " select $1, s.id, 1, now() - interval '1 hour', now() - interval '1 day'" +
      " from public.ssong_sentences s where s.lang = 'en' order by s.content_key limit $2",
    [uid, n],
  );

/** 아직 복습 때가 아닌 단어 n개 (대기 수에 들어가지 않아야 한다) */
const addFutureWords = (uid: string, n: number) =>
  db.query(
    "insert into public.ssong_user_words (user_id, word_id, box, due_at, last_answered_at)" +
      " select $1, w.id, 2, now() + interval '2 days', now()" +
      " from public.ssong_words w where w.lang = 'en' order by w.content_key desc limit $2",
    [uid, n],
  );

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
  expect(files).toContain(TP);
  // 새 마이그레이션 번호는 이미 적용된 가장 마지막 번호보다 뒤여야 한다 (CLAUDE.md 9절).
  // 만들 때의 마지막 번호(20261223000000) 바로 뒤인지 본다. 뒤에 다른 마이그레이션이 더해져도(M10-A 등) 깨지지 않게.
  expect(files.indexOf(TP)).toBe(files.indexOf("20261223000000_ssong_sentences_seed_4.sql") + 1);
  expect(files.indexOf(TP)).toBeGreaterThan(0);
  for (const f of files) await db.exec(sql(f));

  for (const [k, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id) values ($1)", [id]);
    // P: 프로필 없는 사용자 (not_registered 확인용)
    if (k !== "P") {
      await db.query("insert into public.ssong_profiles (user_id, nickname) values ($1, $2)", [id, "user" + k]);
    }
    const s = SETTINGS[k as keyof typeof U];
    if (s) {
      await db.query(
        "insert into public.ssong_user_settings (user_id, lang, purpose, level, updated_at) values ($1,$2,$3,$4, now() - interval '1 day')",
        [id, ...s],
      );
    }
  }
}, 120_000);

describe("응답 모양", () => {
  it("키는 status·today·done·total·all_done·review_due·items 뿐이고 user_id 는 없다", async () => {
    const r = await progress(U.A);
    expect(Object.keys(r).sort()).toEqual(["all_done", "done", "items", "review_due", "status", "today", "total"]);
    expect(JSON.stringify(r)).not.toContain(U.A);
    expect(JSON.stringify(r)).not.toContain("user_id");
    for (const item of r.items) expect(Object.keys(item).sort()).toEqual(["done", "key"]);
  });

  it("today 는 KST 오늘 날짜, 항목은 4개·정해진 순서", async () => {
    const r = await progress(U.A);
    const today = (await one("select (now() at time zone 'Asia/Seoul')::date::text d")).d;
    expect(r.today).toBe(today);
    expect(r.total).toBe(4);
    expect((r.items as any[]).map((i) => i.key)).toEqual(["review", "new_words", "sentence_quiz", "speak_build"]);
  });

  it("로그인·가입 전에는 상태 코드만 돌려준다", async () => {
    expect(await progress(null)).toEqual({ status: "not_authenticated" });
    expect(await progress(U.P)).toEqual({ status: "not_registered" });
  });
});

describe("복습 항목", () => {
  it("복습 대상이 0개면 아무것도 하지 않아도 완료 (갓 가입한 사용자)", async () => {
    const r = await progress(U.A);
    expect(r.review_due).toBe(0);
    expect((await flags(U.A)).review).toBe(true);
    expect(r.done).toBe(1); // 복습만 완료
  });

  it("복습 대상이 남아 있고 오늘 복습을 하지 않았으면 미완료", async () => {
    await addDueWords(U.B, 5);
    const r = await progress(U.B);
    expect(r.review_due).toBe(5);
    expect((await flags(U.B)).review).toBe(false);
    expect(r.done).toBe(0);
  });

  it("아직 때가 아닌 단어는 대기 수에 들어가지 않는다", async () => {
    await addFutureWords(U.B, 3);
    expect((await progress(U.B)).review_due).toBe(5);
  });

  it("대기 수는 단어 + 문장 합산", async () => {
    await addDueSentences(U.B, 4);
    expect((await progress(U.B)).review_due).toBe(9);
    expect((await flags(U.B)).review).toBe(false);
  });

  it("오늘 단어 복습 세트를 마감하면 대상이 남아도 완료 (틀려서 바로 다시 나온 항목 때문)", async () => {
    await addDueWords(U.C, 6);
    expect((await flags(U.C)).review).toBe(false);
    await addWordSet(U.C, "review");
    const r = await progress(U.C);
    expect(r.review_due).toBe(6); // 대상은 그대로 남아 있다
    expect((r.items as any[])[0]).toEqual({ key: "review", done: true });
  });

  it("오늘 문장 복습 세트를 마감해도 복습 항목이 완료된다", async () => {
    await addDueSentences(U.F, 7);
    expect((await flags(U.F)).review).toBe(false);
    await addSquizSet(U.F, "review");
    expect((await flags(U.F)).review).toBe(true);
    expect((await progress(U.F)).review_due).toBe(7);
  });

  it("시작만 하고 마감하지 않은 복습 세트는 완료가 아니다", async () => {
    await addDueWords(U.N, 2);
    await addOpenWordSet(U.N, "review");
    expect((await flags(U.N)).review).toBe(false);
  });

  it("다른 언어를 배우는 사용자에게 영어 복습 대상은 세지 않는다", async () => {
    await addDueWords(U.M, 5);
    await addDueSentences(U.M, 5);
    const r = await progress(U.M);
    expect(r.review_due).toBe(0);
    expect((await flags(U.M)).review).toBe(true);
  });
});

describe("새 단어 항목", () => {
  it("오늘 새 단어 세트를 마감하면 완료", async () => {
    expect((await flags(U.D)).new_words).toBe(false);
    await addWordSet(U.D, "new");
    expect((await flags(U.D)).new_words).toBe(true);
  });

  it("복습 세트는 새 단어 항목으로 세지 않는다", async () => {
    expect((await flags(U.C)).new_words).toBe(false); // C 는 복습 세트만 마감했다
  });

  it("시작만 하고 마감하지 않은 세트는 완료가 아니다", async () => {
    await addOpenWordSet(U.K, "new");
    expect((await flags(U.K)).new_words).toBe(false);
  });

  it("실제 흐름(ssong_start_session → ssong_submit_answers)으로도 완료된다", async () => {
    const s = await rpc(U.A, "select public.ssong_start_session(10) r");
    expect(s.status).toBe("ok");
    expect((await flags(U.A)).new_words).toBe(false); // 아직 제출 전
    const quiz = (await one("select quiz from public.ssong_study_sessions where id=$1", [s.session_id])).quiz as any[];
    const res = await rpc(U.A, "select public.ssong_submit_answers($1, $2::jsonb) r", [
      s.session_id,
      JSON.stringify(quiz.map((q) => ({ word_id: q.word_id, choice: q.answer }))),
    ]);
    expect(res.status).toBe("ok");
    expect((await flags(U.A)).new_words).toBe(true);
  });
});

describe("문장 퀴즈 항목 (문장 복습과 구분)", () => {
  it("오늘 문장 퀴즈(kind = 'quiz') 세트를 마감하면 완료", async () => {
    expect((await flags(U.E)).sentence_quiz).toBe(false);
    await addSquizSet(U.E, "quiz");
    expect((await flags(U.E)).sentence_quiz).toBe(true);
  });

  it("문장 복습(kind = 'review')은 문장 퀴즈 항목이 아니라 복습 항목이다", async () => {
    const f = await flags(U.F); // F 는 문장 복습만 마감했다
    expect(f.review).toBe(true);
    expect(f.sentence_quiz).toBe(false);
  });

  it("두 종류는 같은 테이블(ssong_squiz_sessions)의 kind 로 구분한다", async () => {
    expect(await rows("select kind, count(*)::int c from public.ssong_squiz_sessions group by kind order by kind")).toEqual([
      { kind: "quiz", c: 1 },
      { kind: "review", c: 1 },
    ]);
  });

  it("실제 흐름(ssong_start_sentence_quiz → ssong_finish_sentence_quiz)으로도 완료된다", async () => {
    const s = await rpc(U.K, "select public.ssong_start_sentence_quiz() r");
    expect(s.status).toBe("ok");
    expect((await flags(U.K)).sentence_quiz).toBe(false);
    const res = await rpc(U.K, "select public.ssong_finish_sentence_quiz($1) r", [s.session_id]);
    expect(res.status).toBe("ok");
    expect((await flags(U.K)).sentence_quiz).toBe(true);
  });
});

describe("말하기·문장 만들기 항목", () => {
  it("말하기만 마감해도 완료", async () => {
    expect((await flags(U.G)).speak_build).toBe(false);
    await addSpeakingSet(U.G);
    expect((await flags(U.G)).speak_build).toBe(true);
  });

  it("문장 만들기만 마감해도 완료", async () => {
    expect((await flags(U.H)).speak_build).toBe(false);
    await addBuildSet(U.H);
    expect((await flags(U.H)).speak_build).toBe(true);
  });

  it("실제 흐름(ssong_start_build → ssong_finish_build)으로도 완료된다", async () => {
    const s = await rpc(U.D, "select public.ssong_start_build() r");
    expect(s.status).toBe("ok");
    expect((await flags(U.D)).speak_build).toBe(false);
    const res = await rpc(U.D, "select public.ssong_finish_build($1) r", [s.session_id]);
    expect(res.status).toBe("ok");
    expect((await flags(U.D)).speak_build).toBe(true);
  });
});

describe("KST 자정 경계", () => {
  it("어제 23:59:59 에 마감한 세트는 오늘로 세지 않고, 오늘 00:00:00 은 센다", async () => {
    await addDueWords(U.I, 3); // 복습 항목이 자동 완료되지 않게
    await addWordSet(U.I, "new", YESTERDAY_END);
    await addWordSet(U.I, "review", YESTERDAY_END);
    await addSquizSet(U.I, "quiz", YESTERDAY_END);
    await addSquizSet(U.I, "review", YESTERDAY_END);
    await addSpeakingSet(U.I, YESTERDAY_END);
    await addBuildSet(U.I, YESTERDAY_END);
    expect(await flags(U.I)).toEqual({ review: false, new_words: false, sentence_quiz: false, speak_build: false });
    expect((await progress(U.I)).done).toBe(0);

    // 같은 종류를 오늘 0시 정각에 마감하면 모두 완료된다 (경계는 "오늘 0시 이후")
    await addWordSet(U.I, "new");
    await addWordSet(U.I, "review");
    await addSquizSet(U.I, "quiz");
    await addSpeakingSet(U.I);
    const r = await progress(U.I);
    expect(r.done).toBe(4);
    expect(r.all_done).toBe(true);
    expect(r.review_due).toBe(3); // 대상은 그대로
  });
});

describe("모두 완료 / 다른 사용자", () => {
  it("네 항목을 모두 마감하면 4/4, all_done", async () => {
    await addDueWords(U.J, 4);
    await addWordSet(U.J, "review");
    await addWordSet(U.J, "new");
    await addSquizSet(U.J, "quiz");
    await addBuildSet(U.J);
    const r = await progress(U.J);
    expect(r.done).toBe(4);
    expect(r.total).toBe(4);
    expect(r.all_done).toBe(true);
    expect((r.items as any[]).every((i) => i.done)).toBe(true);
  });

  it("다른 사용자의 기록은 내 체크리스트에 들어오지 않는다", async () => {
    // B 는 복습 대상만 있고 아무 세트도 마감하지 않았다. J·I 가 모두 마감해도 B 는 0/4
    const r = await progress(U.B);
    expect(r.done).toBe(0);
    expect((r.items as any[]).every((i) => !i.done)).toBe(true);
    // G 는 말하기만 했다 (복습은 대상이 0개라 완료)
    expect(await flags(U.G)).toEqual({ review: true, new_words: false, sentence_quiz: false, speak_build: true });
  });

  it("설정이 없는 사용자도 오류 없이 읽힌다 (언어는 en 으로 본다)", async () => {
    const r = await progress(U.N);
    expect(r.status).toBe("ok");
    expect(r.review_due).toBe(2); // addDueWords 로 넣은 영어 단어 2개
  });

  it("done 은 완료한 항목 수와 같고 all_done 은 done = total 일 때만 참 (모든 사용자)", async () => {
    for (const uid of Object.values(U)) {
      const r = await progress(uid);
      if (r.status !== "ok") continue;
      const done = (r.items as any[]).filter((i) => i.done).length;
      expect(r.done, uid).toBe(done);
      expect(r.all_done, uid).toBe(done === r.total);
    }
  });
});

describe("권한·쓰기 없음", () => {
  it("authenticated 만 실행할 수 있고 anon·PUBLIC 은 불가", async () => {
    const priv = async (role: string) =>
      (await one("select has_function_privilege($1, 'public.ssong_get_today_progress()', 'execute') p", [role])).p;
    expect(await priv("authenticated")).toBe(true);
    expect(await priv("anon")).toBe(false);
    expect(await priv("public")).toBe(false);
    await expect(as(null, "select public.ssong_get_today_progress()", [], "anon")).rejects.toThrow(/permission denied/);
    await expect(as(U.A, "select public.ssong_get_today_progress()", [], "anon")).rejects.toThrow(/permission denied/);
  });

  it("SECURITY DEFINER + search_path = '' + STABLE 로 선언되어 있다", async () => {
    const d = await one(
      "select prosecdef, proconfig, provolatile from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and proname='ssong_get_today_progress'",
    );
    expect(d.prosecdef).toBe(true);
    expect(d.proconfig).toEqual(['search_path=""']);
    expect(d.provolatile).toBe("s"); // stable
  });

  it("호출해도 어떤 ssong_ 테이블의 행 수도 바뀌지 않는다", async () => {
    const snapshot = async () =>
      rows(
        "select c.relname," +
          " (xpath('/row/c/text()', query_to_xml(format('select count(*) c from public.%I', c.relname), false, true, '')))[1]::text::int as n" +
          " from pg_class c join pg_namespace n on n.oid = c.relnamespace" +
          " where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'ssong\\_%'" +
          " order by c.relname",
      );
    const before = await snapshot();
    expect(before.length).toBeGreaterThan(15);
    for (const uid of [...Object.values(U), null]) await progress(uid);
    expect(await snapshot()).toEqual(before);
  });

  it("읽기 전용 트랜잭션 안에서도 동작한다 (같은 트랜잭션의 쓰기는 거부된다)", async () => {
    await db.exec("begin transaction read only");
    try {
      await db.exec("set role authenticated");
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [U.J]);
      const r = (await db.query<any>("select public.ssong_get_today_progress() r")).rows[0].r;
      expect(r.status).toBe("ok");
      expect(r.done).toBe(4);
      await db.exec("reset role");
      await expect(db.query("create table probe_write_check (x int)")).rejects.toThrow(/read-only|25006/i);
    } finally {
      await db.exec("rollback");
    }
  });

  it("기존 함수를 교체하지 않았다 (ssong_get_dashboard 는 그대로 동작, 새 함수는 하나뿐)", async () => {
    const d = await rpc(U.J, "select public.ssong_get_dashboard() r");
    expect(d.status).toBe("ok");
    expect(d.review_due).toBe(4);
    expect(
      await count(
        "select count(*) c from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname='ssong_get_today_progress'",
      ),
    ).toBe(1);
  });
});
