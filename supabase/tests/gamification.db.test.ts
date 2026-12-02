// M3 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음): XP, 연속 출석, 친구, 주간 랭킹, 기존 기록 채우기
// Supabase 흉내는 review.db.test.ts 와 같다. M3 직전까지 적용 → "기존 사용자 기록"을 넣고 → M3 적용.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIG_DIR = join(__dirname, "..", "migrations");
const M3 = "20261206000000_ssong_gamification.sql";

// A·B·C: 실제 제출 흐름, E: 기존 기록 채우기, F: 가입 안 함, G: 실패 횟수, S*: 연속 출석, R*: 랭킹
const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  C: "cccccccc-0000-4000-8000-000000000003",
  E: "eeeeeeee-0000-4000-8000-000000000005",
  F: "ffffffff-0000-4000-8000-000000000006",
  G: "99999999-0000-4000-8000-000000000007",
  S1: "51515151-0000-4000-8000-000000000011",
  S2: "52525252-0000-4000-8000-000000000012",
  S3: "53535353-0000-4000-8000-000000000013",
  R1: "61616161-0000-4000-8000-000000000021",
  R2: "62626262-0000-4000-8000-000000000022",
  R3: "63636363-0000-4000-8000-000000000023",
  R4: "64646464-0000-4000-8000-000000000024",
} as const;

const db = new PGlite();
const sql = (file: string) => readFileSync(join(MIG_DIR, file), "utf8");
const rows = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
const count = async (q: string, p: unknown[] = []) => Number((await rows(q, p))[0].c);
const DAY = 86400e3;

/** 한국 날짜 기준 이번 주 월요일 0시(KST) */
function kstWeekStart(d: Date): Date {
  const kst = new Date(d.getTime() + 9 * 3600e3);
  const dow = (kst.getUTCDay() + 6) % 7; // 월 = 0
  const midnight = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) - 9 * 3600e3;
  return new Date(midnight - dow * DAY);
}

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
const startNew = (uid: string) => rpc(uid, "select public.ssong_start_session(10) r");
const submit = (uid: string, sid: string, answers: unknown) =>
  rpc(uid, "select public.ssong_submit_answers($1, $2::jsonb) r", [sid, JSON.stringify(answers)]);
const dashboard = (uid: string | null) => rpc(uid, "select public.ssong_get_dashboard() r");
const myCode = (uid: string | null) => rpc(uid, "select public.ssong_get_friend_code() r");
const addFriend = (uid: string | null, code: string) => rpc(uid, "select public.ssong_add_friend($1) r", [code]);
const ranking = (uid: string | null) => rpc(uid, "select public.ssong_get_weekly_ranking() r");
const quizOf = async (sid: string) => (await rows("select quiz from public.ssong_study_sessions where id=$1", [sid]))[0].quiz;
const answersFor = (quiz: any[], wrongCount: number) =>
  quiz.map((q, i) => ({ word_id: q.word_id, choice: i < wrongCount ? (q.answer + 1) % q.choices.length : q.answer }));
const xpRows = (uid: string) =>
  rows("select session_id, kind, xp, created_at from public.ssong_xp_events where user_id=$1 order by created_at, kind", [uid]);

/** 제출된 빈 세션 하나 + XP 기록 하나 (연속 출석·랭킹 시나리오용, 슈퍼유저로 직접 넣는다) */
async function addXp(uid: string, at: string | Date, xp = 20, kind: "set_bonus" | "correct" = "set_bonus") {
  const sid = (
    await rows(
      "insert into public.ssong_study_sessions (user_id, word_ids, lang, level, purpose, quiz, created_at, submitted_at) values ($1,'{}','en',0,'daily','[]',$2,$2) returning id",
      [uid, at],
    )
  )[0].id;
  await db.query("insert into public.ssong_xp_events (user_id, session_id, kind, xp, created_at) values ($1,$2,$3,$4,$5)", [
    uid,
    sid,
    kind,
    xp,
    at,
  ]);
}
const streakAt = async (uid: string, now: string) =>
  (await rows("select streak, attended_today from public.ssong_streak($1, $2)", [uid, now]))[0];
const rankingAt = async (uid: string, now: string) =>
  (await rows("select public.ssong_weekly_ranking($1, $2) r", [uid, now]))[0].r;

// 기존 사용자 E 의 기록 (M3 이전)
let eOld = "";
let eYesterday = "";
let eToday = "";
let ePending = "";
const testNow = new Date();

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
  for (const f of files.filter((f) => f < M3)) await db.exec(sql(f));

  let n = 0;
  for (const [k, id] of Object.entries(U)) {
    n += 1;
    await db.query("insert into auth.users (id) values ($1)", [id]);
    if (k === "F") continue; // 가입(프로필) 안 한 사용자
    await db.query("insert into public.ssong_profiles (user_id, nickname) values ($1, $2)", [id, `user${k}${n}`]);
    await db.query("insert into public.ssong_user_settings (user_id, lang, purpose, level) values ($1,'en','daily',0)", [id]);
  }

  // E: 8일 전 M1 시절 세션(문제 정보 없음, 6개 중 5개 정답), 어제 세션(3개 중 2개 정답),
  //    오늘 실제 제출(10개 중 7개 정답), 미제출 세션 1개
  const words = (await rows("select id from public.ssong_words where lang='en' and level=1 order by content_key limit 9")).map(
    (r) => r.id,
  );
  const oldSession = async (at: Date, ws: string[], correct: number) => {
    const sid = (
      await rows(
        "insert into public.ssong_study_sessions (user_id, word_ids, lang, level, purpose, created_at, submitted_at) values ($1,$2,'en',1,'daily',$3,$3) returning id",
        [U.E, ws, at],
      )
    )[0].id;
    for (const [i, w] of ws.entries()) {
      await db.query(
        "insert into public.ssong_study_logs (user_id, word_id, session_id, is_correct, answered_at) values ($1,$2,$3,$4,$5)",
        [U.E, w, sid, i < correct, at],
      );
    }
    return sid;
  };
  eOld = await oldSession(new Date(testNow.getTime() - 8 * DAY), words.slice(0, 6), 5);
  eYesterday = await oldSession(new Date(testNow.getTime() - DAY), words.slice(6, 9), 2);
  const s = await startNew(U.E);
  eToday = s.session_id;
  const r = await submit(U.E, eToday, answersFor(await quizOf(eToday), 3));
  expect([r.status, r.correct, "xp_total" in r]).toEqual(["ok", 7, false]); // M2 응답(아직 XP 없음)
  ePending = (await startNew(U.E)).session_id;

  await db.exec(sql(M3));
}, 60_000);

describe("XP 값 ssong_xp_for", () => {
  it("정답 1개당 10XP + 세트 보너스 20XP, 음수·null 은 0개", async () => {
    const xp = async (c: number | null) => (await rows("select * from public.ssong_xp_for($1)", [c]))[0];
    expect(await xp(0)).toEqual({ correct_xp: 0, bonus_xp: 20 });
    expect(await xp(7)).toEqual({ correct_xp: 70, bonus_xp: 20 });
    expect(await xp(10)).toEqual({ correct_xp: 100, bonus_xp: 20 });
    expect(await xp(-3)).toEqual({ correct_xp: 0, bonus_xp: 20 });
    expect(await xp(null)).toEqual({ correct_xp: 0, bonus_xp: 20 });
  });
});

describe("기존 기록 채우기 (백필)", () => {
  const BACKFILL = () => {
    const text = sql(M3);
    return text.slice(text.indexOf("-- 18)"));
  };

  it("제출된 세션마다 정답 XP + 보너스, 시각은 제출 시각, 미제출 세션은 없음, 기록은 그대로", async () => {
    const ev = await xpRows(U.E);
    const bySession = (sid: string) => ev.filter((e) => e.session_id === sid).map((e) => [e.kind, e.xp]);
    expect(bySession(eOld)).toEqual([
      ["correct", 50],
      ["set_bonus", 20],
    ]);
    expect(bySession(eYesterday)).toEqual([
      ["correct", 20],
      ["set_bonus", 20],
    ]);
    expect(bySession(eToday)).toEqual([
      ["correct", 70],
      ["set_bonus", 20],
    ]);
    expect(bySession(ePending)).toEqual([]);
    const oldAt = (await rows("select submitted_at from public.ssong_study_sessions where id=$1", [eOld]))[0].submitted_at;
    expect(ev.filter((e) => e.session_id === eOld).every((e) => e.created_at.getTime() === oldAt.getTime())).toBe(true);
    expect(await count("select count(*) c from public.ssong_study_logs where user_id=$1", [U.E])).toBe(19);
  });

  it("다시 돌려도 늘지 않는다 (멱등)", async () => {
    const before = await rows("select * from public.ssong_xp_events order by id");
    await db.exec(BACKFILL());
    await db.exec(BACKFILL());
    expect(await rows("select * from public.ssong_xp_events order by id")).toEqual(before);
  });

  it("대시보드: XP 합계·오늘·이번 주·연속 출석(어제+오늘 = 2)", async () => {
    const total = await count("select sum(xp) c from public.ssong_xp_events where user_id=$1", [U.E]);
    expect(total).toBe(200);
    const d = await dashboard(U.E);
    const ws = kstWeekStart(testNow);
    const yesterdayAt = new Date(testNow.getTime() - DAY);
    expect([d.today_xp, d.streak, d.attended_today]).toEqual([90, 2, true]);
    expect(d.week_xp).toBe(90 + (yesterdayAt >= ws ? 40 : 0));
  });
});

describe("제출 → XP", () => {
  let sid = "";
  let first: any;

  it("새로 제출: 서버 판정 정답 수로 XP, 응답에 xp_correct·xp_bonus·xp_total 추가 (기존 필드 유지)", async () => {
    sid = (await startNew(U.A)).session_id;
    first = await submit(U.A, sid, answersFor(await quizOf(sid), 3));
    expect([first.status, first.kind, first.total, first.correct]).toEqual(["ok", "new", 10, 7]);
    expect(first.results).toHaveLength(10);
    expect([first.xp_correct, first.xp_bonus, first.xp_total]).toEqual([70, 20, 90]);
    expect((await xpRows(U.A)).map((e) => [e.kind, e.xp])).toEqual([
      ["correct", 70],
      ["set_bonus", 20],
    ]);
  });

  it("같은 세션 재제출(다른 답이어도) → already_submitted, 같은 XP, 중복 없음", async () => {
    for (const wrong of [3, 0]) {
      const r = await submit(U.A, sid, answersFor(await quizOf(sid), wrong));
      expect([r.status, r.xp_correct, r.xp_bonus, r.xp_total]).toEqual(["already_submitted", 70, 20, 90]);
    }
    expect(await count("select count(*) c from public.ssong_xp_events where user_id=$1", [U.A])).toBe(2);
  });

  it("직접 중복 기록 시도는 유니크 제약으로 막힌다", async () => {
    await expect(
      db.query("insert into public.ssong_xp_events (user_id, session_id, kind, xp) values ($1,$2,'correct',10)", [U.A, sid]),
    ).rejects.toThrow(/unique|duplicate/i);
  });

  it("모두 틀려도 세트 보너스 20XP (0XP 행은 만들지 않음)", async () => {
    const s2 = (await startNew(U.A)).session_id;
    const quiz = await quizOf(s2);
    const r = await submit(U.A, s2, answersFor(quiz, quiz.length));
    expect([r.correct, r.xp_correct, r.xp_bonus, r.xp_total]).toEqual([0, 0, 20, 20]);
    expect((await rows("select kind from public.ssong_xp_events where session_id=$1", [s2])).map((e) => e.kind)).toEqual([
      "set_bonus",
    ]);
    const d = await dashboard(U.A);
    expect([d.today_xp, d.streak, d.attended_today]).toEqual([110, 1, true]);
    expect(d.week_xp).toBe(110);
  });

  it("오늘 아직 안 한 사용자: 0XP, 연속 0, 미출석. 기존 대시보드 필드는 그대로", async () => {
    const d = await dashboard(U.C);
    expect([d.today_xp, d.week_xp, d.streak, d.attended_today]).toEqual([0, 0, 0, false]);
    for (const k of ["lang", "today", "today_words", "review_due", "learned_words", "levels", "grass_start", "grass"]) {
      expect(d).toHaveProperty(k);
    }
  });
});

describe("연속 출석 ssong_streak", () => {
  beforeAll(async () => {
    // S1: KST 11-28, 11-29, 11-30 연속 (낮 시간)
    for (const day of ["2026-11-28", "2026-11-29", "2026-11-30"]) await addXp(U.S1, `${day}T12:00:00+09:00`);
    // S2: 11-26, (11-27 건너뜀), 11-28, 11-29 + 같은 날 두 세트
    for (const at of ["2026-11-26T10:00:00+09:00", "2026-11-28T10:00:00+09:00", "2026-11-29T09:00:00+09:00", "2026-11-29T21:00:00+09:00"]) {
      await addXp(U.S2, at);
    }
    // S3: KST 자정 경계 — 11-30 23:59:59 와 12-01 00:00:00
    await addXp(U.S3, "2026-11-30T14:59:59Z");
    await addXp(U.S3, "2026-11-30T15:00:00Z");
  });

  it("이어짐: 오늘 했으면 오늘까지", async () => {
    expect(await streakAt(U.S1, "2026-11-30T20:00:00+09:00")).toEqual({ streak: 3, attended_today: true });
  });

  it("오늘 아직 안 함: 어제까지 이어졌으면 끊기지 않음", async () => {
    expect(await streakAt(U.S1, "2026-12-01T10:00:00+09:00")).toEqual({ streak: 3, attended_today: false });
  });

  it("하루 건너뜀: 어제도 오늘도 없으면 0, 중간에 빠진 날 앞은 세지 않음, 같은 날 여러 세트는 하루", async () => {
    expect(await streakAt(U.S1, "2026-12-02T10:00:00+09:00")).toEqual({ streak: 0, attended_today: false });
    expect(await streakAt(U.S2, "2026-11-29T22:00:00+09:00")).toEqual({ streak: 2, attended_today: true });
    expect(await streakAt(U.S2, "2026-11-28T22:00:00+09:00")).toEqual({ streak: 1, attended_today: true });
  });

  it("KST 자정 경계", async () => {
    // 12-01 00:00 KST 직전: 11-30 만 보인다(이후 기록은 제외) → 오늘 출석
    expect(await streakAt(U.S3, "2026-11-30T14:59:59Z")).toEqual({ streak: 1, attended_today: true });
    // 12-01 KST: 11-30 + 12-01 = 2일
    expect(await streakAt(U.S3, "2026-12-01T14:59:59Z")).toEqual({ streak: 2, attended_today: true });
    // 12-02 00:00 KST: 오늘 아직 → 어제까지 2일
    expect(await streakAt(U.S3, "2026-12-01T15:00:00Z")).toEqual({ streak: 2, attended_today: false });
    // 12-03 00:00 KST: 끊김
    expect(await streakAt(U.S3, "2026-12-02T15:00:00Z")).toEqual({ streak: 0, attended_today: false });
  });

  it("기록이 없으면 0", async () => {
    expect(await streakAt(U.C, "2026-12-01T10:00:00+09:00")).toEqual({ streak: 0, attended_today: false });
  });
});

describe("친구 코드·친구 추가", () => {
  let codeA = "";
  let codeB = "";

  it("내 코드: 8자, 헷갈리는 글자(0/O/1/I/L) 없음, 다시 불러도 같은 코드", async () => {
    const a = await myCode(U.A);
    expect(a.status).toBe("ok");
    expect(a.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    expect((await myCode(U.A)).code).toBe(a.code);
    codeA = a.code;
    codeB = (await myCode(U.B)).code;
    expect(codeB).not.toBe(codeA);
    expect(await count("select count(*) c from public.ssong_friend_codes where user_id=$1", [U.A])).toBe(1);
  });

  it("코드 형식: 여러 사용자 코드가 모두 형식에 맞고 서로 다르다", async () => {
    const codes = [];
    for (const uid of [U.C, U.E, U.G, U.S1, U.S2, U.S3]) codes.push((await myCode(uid)).code);
    for (const c of codes) expect(c).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    expect(new Set([...codes, codeA, codeB]).size).toBe(codes.length + 2);
  });

  it("잘못된 코드·자기 자신·비로그인·미가입", async () => {
    expect((await addFriend(U.A, "ZZZZZZZZ")).status).toBe("invalid_code");
    expect((await addFriend(U.A, "")).status).toBe("invalid_code");
    expect((await addFriend(U.A, "O0I1LABC")).status).toBe("invalid_code");
    expect((await addFriend(U.A, codeA)).status).toBe("self");
    expect((await addFriend(null, codeB)).status).toBe("not_authenticated");
    expect((await addFriend(U.F, codeB)).status).toBe("not_registered");
    expect((await myCode(U.F)).status).toBe("not_registered");
    expect((await myCode(null)).status).toBe("not_authenticated");
    expect(await count("select count(*) c from public.ssong_friendships")).toBe(0);
  });

  it("정상 추가(소문자·하이픈·공백 허용) → 양방향 두 행, 닉네임만 돌려줌", async () => {
    const input = ` ${codeB.slice(0, 4).toLowerCase()}-${codeB.slice(4)} `;
    const r = await addFriend(U.A, input);
    expect(r).toEqual({ status: "ok", nickname: "userB2" });
    const fr = await rows("select user_id, friend_id from public.ssong_friendships order by user_id");
    expect(fr).toEqual([
      { user_id: U.A, friend_id: U.B },
      { user_id: U.B, friend_id: U.A },
    ]);
  });

  it("이미 친구: 어느 쪽에서 다시 입력해도 already_friends, 행은 그대로", async () => {
    expect((await addFriend(U.A, codeB)).status).toBe("already_friends");
    expect((await addFriend(U.B, codeA)).status).toBe("already_friends");
    expect(await count("select count(*) c from public.ssong_friendships")).toBe(2);
  });

  it("자기 자신·중복 행은 제약으로도 막힌다", async () => {
    await expect(
      db.query("insert into public.ssong_friendships (user_id, friend_id) values ($1,$1)", [U.C]),
    ).rejects.toThrow(/ssong_friendships_not_self/);
    await expect(
      db.query("insert into public.ssong_friendships (user_id, friend_id) values ($1,$2)", [U.A, U.B]),
    ).rejects.toThrow(/duplicate|unique/i);
  });
});

describe("실패 횟수 제한", () => {
  it("1시간 안에 10회 실패하면 올바른 코드도 too_many_attempts, 구간이 지나면 다시 가능", async () => {
    const codeC = (await myCode(U.C)).code;
    const codeG = (await myCode(U.G)).code;
    for (let i = 0; i < 10; i += 1) expect((await addFriend(U.G, `BAD${i}`)).status).toBe("invalid_code");
    expect((await addFriend(U.G, codeC)).status).toBe("too_many_attempts");
    expect((await addFriend(U.G, "ZZZZZZZZ")).status).toBe("too_many_attempts");
    expect(await count("select failures c from public.ssong_friend_code_failures where user_id=$1", [U.G])).toBe(10);
    // 다른 사용자는 영향 없음
    expect((await addFriend(U.C, "ZZZZZZZZ")).status).toBe("invalid_code");
    // 구간 시작을 61분 전으로 옮기면(시간 경과 흉내) 다시 시도 가능, 실패 수는 새 구간에서 1부터
    await db.query(
      "update public.ssong_friend_code_failures set window_started_at = now() - interval '61 minutes' where user_id=$1",
      [U.G],
    );
    expect((await addFriend(U.G, "ZZZZZZZZ")).status).toBe("invalid_code");
    expect(await count("select failures c from public.ssong_friend_code_failures where user_id=$1", [U.G])).toBe(1);
    expect((await addFriend(U.G, codeC)).status).toBe("ok");
    // self·already_friends 는 실패로 세지 않는다
    expect((await addFriend(U.G, codeG)).status).toBe("self");
    expect((await addFriend(U.G, codeC)).status).toBe("already_friends");
    expect(await count("select failures c from public.ssong_friend_code_failures where user_id=$1", [U.G])).toBe(1);
  });
});

describe("주간 랭킹", () => {
  // 기준 시각: 2026-12-02(수) 12:00 KST → 이번 주 = 2026-11-30(월) 00:00 KST = 2026-11-29T15:00:00Z 부터
  const NOW = "2026-12-02T03:00:00Z";

  beforeAll(async () => {
    for (const [a, b] of [
      [U.R1, U.R2],
      [U.R1, U.R3],
    ] as const) {
      await db.query("insert into public.ssong_friendships (user_id, friend_id) values ($1,$2),($2,$1)", [a, b]);
    }
    await addXp(U.R1, "2026-11-29T14:59:59Z", 100); // 지난주 일요일 23:59:59 KST → 제외
    await addXp(U.R1, "2026-11-29T15:00:00Z", 30); // 월요일 0시 정각 → 포함
    await addXp(U.R1, "2026-12-01T06:00:00Z", 20, "correct"); // R1 은 50XP 를 12-01 15:00 KST 에 달성
    await addXp(U.R2, "2026-12-01T00:00:00Z", 50); // R1 과 동점, 먼저 달성(닉네임 순과 반대)
    await addXp(U.R3, "2026-11-30T05:00:00Z", 80);
    await addXp(U.R3, "2026-12-02T04:00:00Z", 500); // 기준 시각 이후 → 제외
    await addXp(U.R4, "2026-11-30T05:00:00Z", 900); // 친구 아님 → 보이지 않음
  });

  it("나와 친구만, XP 순, 동점은 마지막 XP 를 먼저 달성한 사람이 위, 월요일 0시 KST 경계", async () => {
    const r = await rankingAt(U.R1, NOW);
    expect(r.status).toBe("ok");
    expect(r.week_start).toBe("2026-11-30");
    expect(r.friend_count).toBe(2);
    expect(r.entries.map((e: any) => [e.rank, e.nickname, e.xp, e.is_me])).toEqual([
      [1, "userR312", 80, false],
      [2, "userR211", 50, false],
      [3, "userR110", 50, true],
    ]);
  });

  it("친구 쪽(R2)에서 봐도 같은 기준, R1 이 달성하기 전 시각이면 R1 은 30XP, 월요일 0시 직전은 지난주", async () => {
    const r = await rankingAt(U.R2, NOW);
    expect(r.friend_count).toBe(1);
    expect(r.entries.map((e: any) => [e.nickname, e.xp, e.is_me])).toEqual([
      ["userR211", 50, true],
      ["userR110", 50, false],
    ]);
    const before = await rankingAt(U.R2, "2026-12-01T05:59:59Z");
    expect(before.entries.map((e: any) => [e.nickname, e.xp])).toEqual([
      ["userR211", 50],
      ["userR110", 30],
    ]);
    // 월요일 0시 직전 기준이면 지난주 → R1 은 100XP(지난주 기록)로 계산된다
    const lastWeek = await rankingAt(U.R2, "2026-11-29T14:59:59Z");
    expect(lastWeek.week_start).toBe("2026-11-23");
    expect(lastWeek.entries.map((e: any) => [e.nickname, e.xp])).toEqual([
      ["userR110", 100],
      ["userR211", 0],
    ]);
  });

  it("응답에는 순위·닉네임·XP·연속 출석·본인 여부만 (user_id·코드 없음)", async () => {
    const r = await rankingAt(U.R1, NOW);
    for (const e of r.entries) expect(Object.keys(e).sort()).toEqual(["is_me", "nickname", "rank", "streak", "xp"]);
    const text = JSON.stringify(r);
    for (const id of Object.values(U)) expect(text).not.toContain(id);
    // 출석은 세트 보너스 기록 기준: R1 은 11-29·11-30 출석(12-01 은 정답 XP 뿐) → 12-02 기준 끊김, R2 는 12-01 출석 → 1
    const streakOf = (name: string) => r.entries.find((e: any) => e.nickname === name).streak;
    expect([streakOf("userR110"), streakOf("userR211")]).toEqual([0, 1]);
  });

  it("RPC: 친구가 없으면 나 혼자, 친구가 있으면 함께 (실제 now 기준)", async () => {
    const c = await ranking(U.E);
    expect([c.status, c.friend_count, c.entries.length, c.entries[0].is_me]).toEqual(["ok", 0, 1, true]);
    const a = await ranking(U.A);
    expect(a.friend_count).toBe(1);
    expect(a.entries.map((e: any) => [e.nickname, e.xp, e.is_me])).toEqual([
      ["userA1", 110, true],
      ["userB2", 0, false],
    ]);
    expect(a.entries[0].streak).toBe(1);
    expect((await ranking(null)).status).toBe("not_authenticated");
    expect((await ranking(U.F)).status).toBe("not_registered");
  });
});

describe("프라이버시·권한", () => {
  it("다른 사용자의 XP 기록·친구 코드·친구 관계는 직접 조회할 수 없다 (본인 행만)", async () => {
    const ev = await as(U.B, "select user_id from public.ssong_xp_events");
    expect(ev.every((r) => r.user_id === U.B)).toBe(true);
    expect(await as(U.B, "select * from public.ssong_xp_events where user_id=$1", [U.A])).toEqual([]);
    const codes = await as(U.B, "select user_id from public.ssong_friend_codes");
    expect(codes).toEqual([{ user_id: U.B }]);
    expect(await as(U.B, "select * from public.ssong_friend_codes where user_id=$1", [U.A])).toEqual([]);
    const fr = await as(U.B, "select user_id, friend_id from public.ssong_friendships");
    expect(fr).toEqual([{ user_id: U.B, friend_id: U.A }]);
    // 친구의 다른 친구 관계도 보이지 않는다
    expect(await as(U.R2, "select * from public.ssong_friendships where user_id=$1", [U.R1])).toEqual([]);
  });

  it("authenticated: 직접 쓰기·실패 횟수 테이블·내부 함수 불가", async () => {
    const sid = (await rows("select id from public.ssong_study_sessions limit 1"))[0].id;
    for (const q of [
      `insert into public.ssong_xp_events (user_id, session_id, kind, xp) values ('${U.B}', '${sid}', 'set_bonus', 999)`,
      `update public.ssong_xp_events set xp = 999 where user_id = '${U.B}'`,
      `delete from public.ssong_xp_events where user_id = '${U.B}'`,
      `insert into public.ssong_friendships (user_id, friend_id) values ('${U.B}', '${U.C}')`,
      `insert into public.ssong_friend_codes (user_id, code) values ('${U.F}', 'ABCDEFGH')`,
      `update public.ssong_friend_codes set code = 'ABCDEFGH' where user_id = '${U.B}'`,
      "select * from public.ssong_friend_code_failures",
      "select * from public.ssong_xp_for(10)",
      `select * from public.ssong_streak('${U.A}', now())`,
      `select public.ssong_weekly_ranking('${U.A}', now())`,
      `select public.ssong_ensure_friend_code('${U.F}')`,
      "select public.ssong_week_start(now())",
      "select public.ssong_session_result(gen_random_uuid(), 'ok')",
    ]) {
      await expect(as(U.B, q), q).rejects.toThrow(/permission denied/);
    }
  });

  it("anon 은 새 RPC·테이블 모두 접근 불가", async () => {
    for (const q of [
      "select public.ssong_get_friend_code()",
      "select public.ssong_add_friend('ABCDEFGH')",
      "select public.ssong_get_weekly_ranking()",
      "select public.ssong_get_dashboard()",
      "select public.ssong_submit_answers(gen_random_uuid(), '[]'::jsonb)",
      "select * from public.ssong_xp_events",
      "select * from public.ssong_friend_codes",
      "select * from public.ssong_friendships",
      "select * from public.ssong_friend_code_failures",
    ]) {
      await expect(as(null, q, [], "anon"), q).rejects.toThrow(/permission denied/);
    }
  });

  it("RLS 켜짐, 새 RPC·내부 함수는 search_path 고정, RPC 는 SECURITY DEFINER", async () => {
    const rls = await rows(
      "select relname, relrowsecurity from pg_class where relname in ('ssong_xp_events','ssong_friend_codes','ssong_friendships','ssong_friend_code_failures') order by relname",
    );
    expect(rls.map((r) => r.relrowsecurity)).toEqual([true, true, true, true]);
    const defs = await rows(
      "select proname, prosecdef, proconfig from pg_proc where proname in ('ssong_get_friend_code','ssong_add_friend','ssong_get_weekly_ranking','ssong_get_dashboard','ssong_submit_answers','ssong_session_result','ssong_streak','ssong_weekly_ranking','ssong_ensure_friend_code')",
    );
    expect(defs).toHaveLength(9);
    for (const d of defs) expect([d.proname, d.prosecdef, d.proconfig]).toEqual([d.proname, true, ['search_path=""']]);
    const pure = await rows("select proname, proconfig from pg_proc where proname in ('ssong_xp_for','ssong_week_start')");
    expect(pure).toHaveLength(2);
    for (const d of pure) expect(d.proconfig).toEqual(['search_path=""']);
  });
});
