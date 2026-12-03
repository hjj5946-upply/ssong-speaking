// M2-A 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음)
// Supabase 흉내: auth 스키마·auth.uid(), anon/authenticated 역할, public 기본 권한(새 객체가 열리는 상태).
// 마이그레이션 전체를 순서대로 적용하고, M2 직전에 "기존 사용자 기록"을 넣어 채우기(backfill)까지 확인한다.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIG_DIR = join(__dirname, "..", "migrations");
const M2 = "20261205000000_ssong_review.sql";

const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  C: "cccccccc-0000-4000-8000-000000000003",
  D: "dddddddd-0000-4000-8000-000000000004",
  E: "eeeeeeee-0000-4000-8000-000000000005",
} as const;

const db = new PGlite();
let lv1: string[] = [];
let oldSession = "";
let oldPending = "";
const oldAnsweredAt = "2026-12-01T05:00:00Z"; // KST 12-01 14:00

const sql = (file: string) => readFileSync(join(MIG_DIR, file), "utf8");
const rows = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
const count = async (q: string, p: unknown[] = []) => Number((await rows(q, p))[0].c);
const kstDate = (d: Date) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const kstMidnight = (date: string, addDays = 0) =>
  new Date(Date.parse(`${date}T00:00:00+09:00`) + addDays * 86400e3);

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
const startNew = (uid: string, c = 10) => rpc(uid, "select public.ssong_start_session($1) r", [c]);
const startReview = (uid: string, c = 10) => rpc(uid, "select public.ssong_start_review($1) r", [c]);
const submit = (uid: string | null, sid: string, answers: unknown) =>
  rpc(uid, "select public.ssong_submit_answers($1, $2::jsonb) r", [sid, JSON.stringify(answers)]);
const dashboard = (uid: string | null) => rpc(uid, "select public.ssong_get_dashboard() r");
const sessionRow = async (sid: string) => (await rows("select * from public.ssong_study_sessions where id=$1", [sid]))[0];
const userWords = (uid: string) => rows("select * from public.ssong_user_words where user_id=$1 order by word_id", [uid]);
const answersFor = (quiz: any[], wrongCount: number) =>
  quiz.map((q, i) => ({ word_id: q.word_id, choice: i < wrongCount ? (q.answer + 1) % q.choices.length : q.answer }));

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
  for (const f of files.filter((f) => f < M2)) await db.exec(sql(f));

  let n = 0;
  for (const [k, id] of Object.entries(U)) {
    n += 1;
    await db.query("insert into auth.users (id) values ($1)", [id]);
    await db.query("insert into public.ssong_profiles (user_id, nickname) values ($1, $2)", [id, `user${k}${n}`]);
    await db.query(
      "insert into public.ssong_user_settings (user_id, lang, purpose, level) values ($1,'en','daily',$2)",
      [id, k === "E" ? 1 : 0],
    );
  }

  // M2 이전 상태: 사용자 E 의 기존 기록(Lv1 10개: 7 정답, 3 오답) + 제출된 옛 세션 + 미제출 옛 세션
  lv1 = (await rows("select id from public.ssong_words where lang='en' and level=1 order by content_key limit 12")).map(
    (r) => r.id,
  );
  oldSession = (
    await rows(
      "insert into public.ssong_study_sessions (user_id, word_ids, lang, level, purpose, created_at, submitted_at) values ($1,$2,'en',1,'daily',$3,$3) returning id",
      [U.E, lv1.slice(0, 10), oldAnsweredAt],
    )
  )[0].id;
  for (const [i, w] of lv1.slice(0, 10).entries()) {
    await db.query(
      "insert into public.ssong_study_logs (user_id, word_id, session_id, is_correct, answered_at) values ($1,$2,$3,$4,$5)",
      [U.E, w, oldSession, i < 7, oldAnsweredAt],
    );
  }
  oldPending = (
    await rows(
      "insert into public.ssong_study_sessions (user_id, word_ids, lang, level, purpose) values ($1,$2,'en',1,'daily') returning id",
      [U.E, lv1.slice(10, 12)],
    )
  )[0].id;

  await db.exec(sql(M2));
}, 60_000);

describe("간격 계산 ssong_srs_next", () => {
  const next = async (box: number | null, ok: boolean, now: string) =>
    (await rows("select box, due_at from public.ssong_srs_next($1,$2,$3)", [box, ok, now]))[0];
  const now = "2026-12-02T05:00:00Z"; // KST 12-02 14:00

  it("맞히면 +1, 간격 1/3/7/14/30일 (KST 0시)", async () => {
    const days = [1, 3, 7, 14, 30];
    for (let b = 0; b <= 4; b += 1) {
      const r = await next(b, true, now);
      expect(r.box).toBe(b + 1);
      expect(r.due_at.toISOString()).toBe(kstMidnight("2026-12-02", days[b]).toISOString());
    }
  });

  it("상한 5·하한 0·null", async () => {
    const top = await next(5, true, now);
    expect(top.box).toBe(5);
    expect(top.due_at.toISOString()).toBe(kstMidnight("2026-12-02", 30).toISOString());
    expect((await next(-3, true, now)).box).toBe(1);
    expect((await next(9, true, now)).box).toBe(5);
    expect((await next(null, true, now)).box).toBe(1);
  });

  it("틀리면 0, 바로(지금)", async () => {
    for (const b of [0, 1, 3, 5]) {
      const r = await next(b, false, now);
      expect(r.box).toBe(0);
      expect(r.due_at.toISOString()).toBe(new Date(now).toISOString());
    }
  });

  it("KST 자정 경계", async () => {
    expect((await next(0, true, "2026-12-02T14:59:59Z")).due_at.toISOString()).toBe("2026-12-02T15:00:00.000Z");
    expect((await next(0, true, "2026-12-02T15:00:00Z")).due_at.toISOString()).toBe("2026-12-03T15:00:00.000Z");
  });
});

describe("기존 기록 처리", () => {
  it("기존 기록 → user_words: 정답 box1(다음 날 KST 0시), 오답 box0(학습 시각), 기록은 그대로", async () => {
    const byWord = new Map((await userWords(U.E)).map((r) => [r.word_id, r]));
    expect(byWord.size).toBe(10);
    for (const [i, w] of lv1.slice(0, 10).entries()) {
      const r = byWord.get(w);
      if (i < 7) {
        expect([r.box, r.correct_count, r.wrong_count]).toEqual([1, 1, 0]);
        expect(r.due_at.toISOString()).toBe("2026-12-01T15:00:00.000Z");
      } else {
        expect([r.box, r.correct_count, r.wrong_count]).toEqual([0, 0, 1]);
        expect(r.due_at.toISOString()).toBe(new Date(oldAnsweredAt).toISOString());
      }
    }
    expect(await count("select count(*) c from public.ssong_study_logs where user_id=$1", [U.E])).toBe(10);
    expect(await count("select count(*) c from public.ssong_study_logs where choice is not null")).toBe(0);
  });

  it("M2 이전 미제출 세션: 이어하지 않고 제출하면 expired", async () => {
    const s = await startNew(U.E);
    expect(s.status).toBe("ok");
    expect(s.session_id).not.toBe(oldPending);
    expect(s.resumed).toBe(false);
    const r = await submit(U.E, oldPending, [
      { word_id: lv1[10], choice: 0 },
      { word_id: lv1[11], choice: 0 },
    ]);
    expect(r.status).toBe("expired");
  });

  it("M2 이전 제출된 세션: already_submitted + 빈 결과 (null 아님)", async () => {
    const r = await submit(U.E, oldSession, [{ word_id: lv1[0], choice: 0 }]);
    expect(r).toEqual({ status: "already_submitted", kind: "new", session_id: oldSession, total: 0, correct: 0, results: [] });
    expect(await count("select count(*) c from public.ssong_study_logs where user_id=$1", [U.E])).toBe(10);
  });
});

describe("새 단어 세션 + 서버 판정", () => {
  let s: any;
  let quiz: any[];
  let first: any;

  it("시작: 정답 표시 없음, 보기 4개, 서버 저장 정답 = 뜻, 이어하기는 같은 보기", async () => {
    s = await startNew(U.A);
    expect([s.status, s.kind, s.words.length, s.questions.length]).toEqual(["ok", "new", 10, 10]);
    expect("distractors" in s).toBe(false);
    expect(JSON.stringify(s)).not.toContain('"answer"');
    for (const q of s.questions) {
      expect(Object.keys(q).sort()).toEqual(["choices", "word", "word_id"]);
      expect(new Set(q.choices).size).toBe(4);
    }
    const row = await sessionRow(s.session_id);
    quiz = row.quiz;
    expect(row.kind).toBe("new");
    const meaning = new Map(s.words.map((w: any) => [w.id, w.meaning]));
    for (const q of quiz) {
      expect(q.choices[q.answer]).toBe(meaning.get(q.word_id));
      expect(q.choices.filter((c: string) => c === meaning.get(q.word_id))).toHaveLength(1);
    }
    expect(s.questions.map((q: any) => q.choices)).toEqual(quiz.map((q) => q.choices));
    const again = await startNew(U.A);
    expect([again.session_id, again.resumed]).toEqual([s.session_id, true]);
    expect(again.questions).toEqual(s.questions);
  });

  it("잘못된 보기·형식은 invalid_answers, 기록 없음", async () => {
    const good = answersFor(quiz, 0);
    const swap = (v: unknown) => good.map((a, i) => (i === 0 ? v : a));
    const bad: unknown[] = [
      swap({ ...good[0], choice: 4 }),
      swap({ ...good[0], choice: -1 }),
      swap({ ...good[0], choice: "1" }),
      swap({ ...good[0], choice: 1.5 }),
      swap({ word_id: good[0]?.word_id, is_correct: true }),
      good.map((a) => ({ word_id: a.word_id, is_correct: true })), // 옛 형식
      good.slice(1),
      [...good.slice(1), good[1]],
      [...good.slice(1), { word_id: lv1[11], choice: 0 }],
      { not: "array" },
    ];
    for (const b of bad) expect((await submit(U.A, s.session_id, b)).status).toBe("invalid_answers");
    expect(await count("select count(*) c from public.ssong_study_logs where user_id=$1", [U.A])).toBe(0);
    expect((await sessionRow(s.session_id)).submitted_at).toBeNull();
  });

  it("남의 세션은 not_found, 비로그인은 not_authenticated", async () => {
    expect((await submit(U.B, s.session_id, answersFor(quiz, 0))).status).toBe("not_found");
    expect((await submit(null, s.session_id, answersFor(quiz, 0))).status).toBe("not_authenticated");
    expect(await count("select count(*) c from public.ssong_study_logs where user_id <> $1", [U.E])).toBe(0);
  });

  it("정상 제출: 서버 판정, 기록·user_words 생성(정답 box1, 오답 box0)", async () => {
    const today = kstDate(new Date());
    first = await submit(U.A, s.session_id, answersFor(quiz, 3));
    expect([first.status, first.kind, first.total, first.correct]).toEqual(["ok", "new", 10, 7]);
    expect(first.results.map((r: any) => r.word_id)).toEqual(quiz.map((q) => q.word_id));
    first.results.forEach((r: any, i: number) => {
      expect(r.answer).toBe(quiz[i].answer);
      expect(r.is_correct).toBe(i >= 3);
      expect(r.box).toBe(i >= 3 ? 1 : 0);
      expect(r.meaning).toBe(quiz[i].choices[quiz[i].answer]);
    });
    const uw = await userWords(U.A);
    expect(uw).toHaveLength(10);
    for (const r of uw) {
      const i = quiz.findIndex((q) => q.word_id === r.word_id);
      if (i >= 3) expect(r.due_at.toISOString()).toBe(kstMidnight(today, 1).toISOString());
      else expect(r.due_at.getTime()).toBeLessThanOrEqual(Date.now());
    }
    const logs = await rows("select choice from public.ssong_study_logs where session_id=$1", [s.session_id]);
    expect(logs).toHaveLength(10);
    expect(logs.every((l) => l.choice !== null)).toBe(true);
  });

  it("같은 제출 두 번(또는 다른 답) → already_submitted, 중복 없음, 같은 결과", async () => {
    const snapshot = await userWords(U.A);
    for (const answers of [answersFor(quiz, 3), answersFor(quiz, 0)]) {
      const r = await submit(U.A, s.session_id, answers);
      expect([r.status, r.correct]).toEqual(["already_submitted", 7]);
      expect(r.results.map((x: any) => [x.word_id, x.is_correct, x.choice])).toEqual(
        first.results.map((x: any) => [x.word_id, x.is_correct, x.choice]),
      );
    }
    expect(await count("select count(*) c from public.ssong_study_logs where user_id=$1", [U.A])).toBe(10);
    expect(await userWords(U.A)).toEqual(snapshot);
    const learned = new Set(quiz.map((q) => q.word_id));
    const next = await startNew(U.A);
    expect(next.words.every((w: any) => !learned.has(w.id))).toBe(true);
  });
});

describe("대시보드", () => {
  it("오늘 수, 복습 대기, 누적, 레벨별, 잔디", async () => {
    const d = await dashboard(U.A);
    expect(d.status).toBe("ok");
    expect(d.today).toBe(kstDate(new Date()));
    expect([d.today_words, d.review_due, d.learned_words]).toEqual([10, 3, 10]);
    expect(d.levels[0]).toEqual({ level: 0, learned: 10, total: 30 });
    expect(d.levels.map((l: any) => l.total)).toEqual([30, 30, 30, 30, 30, 30]);
    expect(d.grass).toEqual([{ date: d.today, count: 10 }]);
    const start = new Date(`${d.grass_start}T00:00:00Z`);
    expect(start.getUTCDay()).toBe(1);
    const days = (Date.parse(`${d.today}T00:00:00Z`) - start.getTime()) / 86400e3;
    expect(days).toBeGreaterThanOrEqual(77);
    expect(days).toBeLessThanOrEqual(83);
    expect((await dashboard(null)).status).toBe("not_authenticated");
  });

  it("KST 자정 경계, 같은 날 같은 단어는 1개, 12주 밖 제외", async () => {
    const today = kstDate(new Date());
    const midnight = kstMidnight(today);
    const words = (await rows("select id from public.ssong_words where level=2 order by content_key limit 3")).map((r) => r.id);
    const sid = (
      await rows(
        "insert into public.ssong_study_sessions (user_id, word_ids, lang, level, purpose, submitted_at) values ($1,$2,'en',2,'daily',now()) returning id",
        [U.D, words],
      )
    )[0].id;
    const log = (w: string, at: Date) =>
      db.query(
        "insert into public.ssong_study_logs (user_id, word_id, session_id, is_correct, answered_at) values ($1,$2,$3,true,$4)",
        [U.D, w, sid, at],
      );
    const [w0, w1, w2] = words as [string, string, string];
    await log(w0, new Date(midnight.getTime() - 1000));
    await log(w1, new Date(midnight.getTime() - 1000));
    await log(w0, midnight);
    await log(w0, new Date(midnight.getTime() + 60e3));
    await log(w2, new Date(midnight.getTime() + 120e3));
    await log(w2, new Date(midnight.getTime() - 120 * 86400e3));
    const d = await dashboard(U.D);
    expect(d.today_words).toBe(2);
    expect(d.grass).toEqual([
      { date: kstDate(new Date(midnight.getTime() - 1000)), count: 2 },
      { date: today, count: 2 },
    ]);
  });
});

describe("복습 세트", () => {
  it("대기 단어만, 뜻 미노출, 이어하기, 제출 후 상자 이동, 틀린 단어는 바로 다음 세트", async () => {
    const s = await startReview(U.A);
    expect([s.status, s.kind, s.words, s.questions.length]).toEqual(["ok", "review", [], 3]);
    expect(JSON.stringify(s)).not.toContain('"meaning"');
    expect(JSON.stringify(s)).not.toContain('"answer"');
    const again = await startReview(U.A);
    expect([again.session_id, again.resumed]).toEqual([s.session_id, true]);
    const quiz = (await sessionRow(s.session_id)).quiz;
    const r = await submit(U.A, s.session_id, answersFor(quiz, 1));
    expect([r.status, r.kind, r.correct]).toEqual(["ok", "review", 2]);
    const uw = new Map((await userWords(U.A)).map((x) => [x.word_id, x]));
    const w0 = uw.get(quiz[0].word_id);
    const w1 = uw.get(quiz[1].word_id);
    expect([w0.box, w0.correct_count, w0.wrong_count]).toEqual([0, 0, 2]);
    expect([w1.box, w1.correct_count, w1.wrong_count]).toEqual([1, 1, 1]);
    const next = await startReview(U.A);
    expect(next.questions.map((q: any) => q.word_id)).toEqual([quiz[0].word_id]);
    await submit(U.A, next.session_id, answersFor((await sessionRow(next.session_id)).quiz, 0));
    expect((await startReview(U.A)).status).toBe("empty");
    expect((await dashboard(U.A)).review_due).toBe(0);
  });

  it("선택 순서: 상자 낮은 순 → due 오래된 순, 미도래 제외, 최대 개수", async () => {
    const ws = (await rows("select id from public.ssong_words where level=3 order by content_key limit 15")).map((r) => r.id);
    const now = Date.now();
    const put = (w: string, box: number, dueOffsetH: number) =>
      db.query(
        "insert into public.ssong_user_words (user_id, word_id, box, due_at, last_answered_at) values ($1,$2,$3,$4,$5)",
        [U.C, w, box, new Date(now + dueOffsetH * 3600e3), new Date(now - 100 * 3600e3)],
      );
    await put(ws[0], 2, -24);
    await put(ws[1], 0, -1);
    await put(ws[2], 0, -48);
    await put(ws[3], 1, -120);
    await put(ws[4], 3, +24);
    const s = await startReview(U.C, 3);
    expect((await sessionRow(s.session_id)).word_ids).toEqual([ws[2], ws[1], ws[3]]);
    await db.query("update public.ssong_study_sessions set submitted_at = now() where id=$1", [s.session_id]);
    for (let i = 5; i < 15; i += 1) await put(ws[i], 1, -2);
    expect((await startReview(U.C, 10)).questions).toHaveLength(10);
    expect((await dashboard(U.C)).review_due).toBe(14);
  });

  it("복습 없음: empty / 설정 없음: no_settings", async () => {
    expect((await startReview(U.B)).status).toBe("empty");
    await db.query("delete from public.ssong_user_settings where user_id=$1", [U.B]);
    expect((await startReview(U.B)).status).toBe("no_settings");
    expect((await dashboard(U.B)).lang).toBe("en");
  });
});

describe("권한·RLS", () => {
  it("anon 은 RPC·테이블 접근 불가", async () => {
    for (const q of [
      "select public.ssong_start_review(10)",
      "select public.ssong_get_dashboard()",
      "select public.ssong_submit_answers(gen_random_uuid(), '[]'::jsonb)",
      "select public.ssong_start_session(10)",
      "select * from public.ssong_user_words",
    ]) {
      await expect(as(null, q, [], "anon"), q).rejects.toThrow(/permission denied/);
    }
  });

  it("authenticated 는 내부 함수·직접 쓰기 불가, 본인 행 조회만", async () => {
    const sid = (await rows("select id from public.ssong_study_sessions limit 1"))[0].id;
    for (const q of [
      "select * from public.ssong_srs_next(0, true, now())",
      "select public.ssong_session_result(gen_random_uuid(), 'ok')",
      "select public.ssong_session_payload(gen_random_uuid(), false)",
      "select * from public.ssong_study_sessions",
      `insert into public.ssong_user_words (user_id, word_id, box, due_at, last_answered_at) values ('${U.A}', '${lv1[0]}', 5, now(), now())`,
      `update public.ssong_user_words set box = 5 where user_id = '${U.A}'`,
      `insert into public.ssong_study_logs (user_id, word_id, session_id, is_correct) values ('${U.A}', '${lv1[0]}', '${sid}', true)`,
    ]) {
      await expect(as(U.A, q), q).rejects.toThrow(/permission denied/);
    }
    const own = await as(U.A, "select user_id from public.ssong_user_words");
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((r) => r.user_id === U.A)).toBe(true);
  });

  it("RLS 켜짐, RPC 는 SECURITY DEFINER + search_path 고정", async () => {
    const rls = await rows(
      "select relrowsecurity from pg_class where relname in ('ssong_user_words','ssong_study_sessions','ssong_study_logs')",
    );
    expect(rls.map((r) => r.relrowsecurity)).toEqual([true, true, true]);
    // ssong_build_quiz 는 M2 에서 만들었지만 20261221000000 에서 삭제하므로 점검 목록에서 뺐다 (D-067)
    const defs = await rows(
      "select proname, prosecdef, proconfig from pg_proc where proname in ('ssong_start_review','ssong_get_dashboard','ssong_submit_answers','ssong_start_session','ssong_session_result','ssong_session_payload')",
    );
    expect(defs).toHaveLength(6);
    for (const d of defs) expect([d.proname, d.prosecdef, d.proconfig]).toEqual([d.proname, true, ['search_path=""']]);
  });
});
