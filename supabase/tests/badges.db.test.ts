// M10-B 업적 배지 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음)
// Supabase 흉내는 todayProgress.db.test.ts 와 같다.
// 순서: M10-B 직전까지 적용 → 사용자·기록을 만들고 랭킹·연속 출석·대시보드를 저장 → M10-B 적용 → 같은 값인지 비교 → 배지 확인.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { BADGE_KEYS } from "@/lib/badges/badges";

const MIG_DIR = join(__dirname, "..", "migrations");
const BG = "20261226000000_ssong_badges.sql";

// KST "오늘 0시" SQL 식과 날짜 도우미
const T0 = "(date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')";
/** n 일 전 낮 12시(KST) */
const daysAgo = (n: number) => `(${T0} - interval '${n} days' + interval '12 hours')`;
/** 3주 전 월요일 0시(KST) */
const W3 = "((date_trunc('week', now() at time zone 'Asia/Seoul') - interval '21 days') at time zone 'Asia/Seoul')";
const TODAY = `(${T0} + interval '1 second')`;

// A: 공개·친구 B, B: 비공개·A 의 친구, C: 공개(전체 랭킹을 보는 사람), E: 기록 없음,
// W49/W50: 학습 단어 49/50, B9/B10: 상자 5 단어 9/10, S6/S7: 최장 연속 6/7(지금은 끊김),
// X299/X300: 한 주 XP 299/300, XB: 주 경계로 나뉜 400, F: 친구 5명 → 1명 삭제, K19/K20: 말하기 통과 19/20,
// P1: 만점 철자 세트, P0: 한 문항 틀린 철자 세트, R: 다섯 활동 모두, R4: 철자 쓰기만 없음,
// T: 오늘 4/4, Q: 실제 철자 쓰기 흐름, N: 가입 안 함
const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  C: "cccccccc-0000-4000-8000-000000000003",
  E: "eeeeeeee-0000-4000-8000-000000000004",
  W49: "10000000-0000-4000-8000-000000000005",
  W50: "10000000-0000-4000-8000-000000000006",
  B9: "10000000-0000-4000-8000-000000000007",
  B10: "10000000-0000-4000-8000-000000000008",
  S6: "10000000-0000-4000-8000-000000000009",
  S7: "10000000-0000-4000-8000-000000000010",
  X299: "10000000-0000-4000-8000-000000000011",
  X300: "10000000-0000-4000-8000-000000000012",
  XB: "10000000-0000-4000-8000-000000000013",
  F: "10000000-0000-4000-8000-000000000014",
  K19: "10000000-0000-4000-8000-000000000015",
  K20: "10000000-0000-4000-8000-000000000016",
  P1: "10000000-0000-4000-8000-000000000017",
  P0: "10000000-0000-4000-8000-000000000018",
  R: "10000000-0000-4000-8000-000000000019",
  R4: "10000000-0000-4000-8000-000000000020",
  T: "10000000-0000-4000-8000-000000000021",
  Q: "10000000-0000-4000-8000-000000000022",
  N: "10000000-0000-4000-8000-000000000023",
} as const;

/** F 의 친구가 될 사람 (배지 조건을 보는 다른 테스트와 겹치지 않게 따로 만든다) */
const FRIENDS = ["20000000-0000-4000-8000-000000000001", "20000000-0000-4000-8000-000000000002",
  "20000000-0000-4000-8000-000000000003", "20000000-0000-4000-8000-000000000004",
  "20000000-0000-4000-8000-000000000005"];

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
const sync = (uid: string | null) => rpc(uid, "select public.ssong_sync_badges() r");
const myBadges = (uid: string | null) => rpc(uid, "select public.ssong_get_my_badges() r");
const setFeatured = (uid: string | null, key: string | null) =>
  rpc(uid, "select public.ssong_set_featured_badge($1) r", [key]);
const markSeen = (uid: string | null) => rpc(uid, "select public.ssong_mark_badges_seen() r");
const friendRanking = (uid: string) => rpc(uid, "select public.ssong_get_weekly_ranking() r");
const globalRanking = (uid: string) => rpc(uid, "select public.ssong_get_global_ranking() r");

/** 동기화 후 획득한 배지 키 집합 */
const earnedKeys = async (uid: string) => {
  await sync(uid);
  return new Set(
    (await rows("select badge_key from public.ssong_user_badges where user_id = $1", [uid])).map((r) => r.badge_key),
  );
};
const badgeOf = async (uid: string, key: string) => ((await myBadges(uid)).badges as any[]).find((b) => b.key === key);

// ---- 기록을 직접 넣는 도우미 (슈퍼유저). at 은 SQL 시각 식 ----

/** XP 한 건 = 단어 복습 세션 한 개 (복습 세션이라 단어 학습 세트·출석에는 들어가지 않는다) */
async function addXp(uid: string, xp: number, at = "now()") {
  const sid = (
    await one(
      `insert into public.ssong_study_sessions (user_id, kind, word_ids, lang, level, purpose, created_at, submitted_at)
       values ($1, 'review', '{}'::uuid[], 'en', 0, 'daily', ${at}, ${at}) returning id`,
      [uid],
    )
  ).id;
  await db.query(
    `insert into public.ssong_xp_events (user_id, session_id, kind, xp, created_at) values ($1, $2, 'correct', $3, ${at})`,
    [uid, sid, xp],
  );
}

/** 새 단어 세트 마감 (학습 기록 n개, wrong 개는 오답) */
async function addWordSet(uid: string, at = TODAY, n = 0, wrong = 0) {
  const sid = (
    await one(
      `insert into public.ssong_study_sessions (user_id, kind, word_ids, lang, level, purpose, created_at, submitted_at)
       values ($1, 'new', '{}'::uuid[], 'en', 0, 'daily', ${at}, ${at}) returning id`,
      [uid],
    )
  ).id;
  if (n > 0) {
    await db.query(
      `insert into public.ssong_study_logs (user_id, word_id, session_id, is_correct, answered_at)
       select $1, w.id, $2, row_number() over (order by w.content_key) > $4, ${at}
         from (select id, content_key from public.ssong_words where lang = 'en' order by content_key limit $3) w`,
      [uid, sid, n, wrong],
    );
  }
  return sid;
}

const addSquizSet = (uid: string, kind: "quiz" | "review", at = TODAY) =>
  db.query(
    `insert into public.ssong_squiz_sessions (user_id, kind, lang, level, purpose, track, items, status, completed, created_at, submitted_at)
     values ($1, $2, 'en', 0, 'daily', 'daily', '[]', 'submitted', true, ${at}, ${at})`,
    [uid, kind],
  );

/** 말하기 세트 제출 + 결과 (통과 passed 개, 실패 failed 개) */
async function addSpeakingSet(uid: string, at = TODAY, passed = 0, failed = 0) {
  const sid = (
    await one(
      `insert into public.ssong_speaking_sessions (user_id, lang, level, purpose, track, items, status, created_at, submitted_at)
       values ($1, 'en', 0, 'daily', 'daily', '[]', 'submitted', ${at}, ${at}) returning id`,
      [uid],
    )
  ).id;
  if (passed + failed > 0) {
    await db.query(
      `insert into public.ssong_speaking_results (session_id, sentence_id, user_id, ord, mode, score, passed, attempts, created_at)
       select $2, s.id, $1, s.rn, 'stt', case when s.rn <= $3 then 85 else 40 end, s.rn <= $3, 1, ${at}
         from (select id, row_number() over (order by content_key) as rn from public.ssong_sentences order by content_key limit $4) s`,
      [uid, sid, passed, passed + failed],
    );
  }
}

const addBuildSet = (uid: string, at = TODAY) =>
  db.query(
    `insert into public.ssong_build_sessions (user_id, lang, level, purpose, track, items, status, completed, created_at, submitted_at)
     values ($1, 'en', 0, 'daily', 'daily', '[]', 'submitted', true, ${at}, ${at})`,
    [uid],
  );

/** 철자 쓰기 세트 완료 마감 + 결과 (n 문항, wrong 개 오답) */
async function addSpellSet(uid: string, at = TODAY, n = 0, wrong = 0) {
  const sid = (
    await one(
      `insert into public.ssong_spell_sessions (user_id, lang, level, purpose, track, items, status, completed, created_at, submitted_at)
       values ($1, 'en', 0, 'daily', 'daily', '[]', 'submitted', true, ${at}, ${at}) returning id`,
      [uid],
    )
  ).id;
  if (n > 0) {
    await db.query(
      `insert into public.ssong_spell_results (session_id, ord, word_id, user_id, answered, correct, answered_at)
       select $2, w.rn, w.id, $1, true, w.rn > $4, ${at}
         from (select id, row_number() over (order by content_key) as rn from public.ssong_words where lang = 'en' order by content_key limit $3) w`,
      [uid, sid, n, wrong],
    );
  }
}

/** 학습한 단어 n개 (상자 box) */
const addUserWords = (uid: string, n: number, box = 1) =>
  db.query(
    `insert into public.ssong_user_words (user_id, word_id, box, due_at, last_answered_at)
     select $1, w.id, $3, now() + interval '3 days', now() - interval '1 day'
       from public.ssong_words w where w.lang = 'en' order by w.content_key limit $2`,
    [uid, n, box],
  );

const befriend = (a: string, b: string) =>
  db.query("insert into public.ssong_friendships (user_id, friend_id) values ($1,$2), ($2,$1)", [a, b]);

/** 배지 키를 뺀 사본 (랭킹 응답이 "추가만" 바뀌었는지 비교) */
function stripBadge(r: any) {
  const copy = JSON.parse(JSON.stringify(r));
  for (const e of copy.entries ?? []) delete e.badge_key;
  if (copy.me) delete copy.me.badge_key;
  return copy;
}

const before: Record<string, any> = {};
let fixedNow = "";
const SNAP_USERS = ["A", "B", "C", "E", "F", "S7", "X300", "R", "T"] as const;

async function snapshot() {
  const out: Record<string, any> = {};
  for (const k of SNAP_USERS) {
    const id = U[k];
    out[k] = {
      friend: (await one("select public.ssong_weekly_ranking($1, $2::timestamptz) r", [id, fixedNow])).r,
      global: (await one("select public.ssong_global_ranking($1, $2::timestamptz) r", [id, fixedNow])).r,
      streak: await one("select * from public.ssong_streak($1, $2::timestamptz)", [id, fixedNow]),
      streakToday: await one("select * from public.ssong_streak($1, now())", [id]),
      dashboard: await rpc(id, "select public.ssong_get_dashboard() r"),
      xp: await one("select count(*)::int c, coalesce(sum(xp),0)::int s from public.ssong_xp_events where user_id = $1", [id]),
    };
  }
  return out;
}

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
  // 새 마이그레이션 번호는 이미 적용된 가장 마지막 번호(20261225000000) 바로 뒤여야 한다 (CLAUDE.md 9절)
  expect(files).toContain(BG);
  expect(files.indexOf(BG)).toBe(files.indexOf("20261225000000_ssong_spelling.sql") + 1);
  for (const f of files.slice(0, files.indexOf(BG))) await db.exec(sql(f));

  for (const [k, id] of [...Object.entries(U), ...FRIENDS.map((id, i) => ["FR" + i, id] as const)]) {
    await db.query("insert into auth.users (id) values ($1)", [id]);
    if (k === "N") continue;
    await db.query("insert into public.ssong_profiles (user_id, nickname) values ($1, $2)", [id, "user" + k]);
    await db.query(
      "insert into public.ssong_user_settings (user_id, lang, purpose, level, updated_at) values ($1, 'en', 'daily', 0, now() - interval '1 day')",
      [id],
    );
  }
  await db.query("update public.ssong_profiles set ranking_public = false where user_id = $1", [U.B]);

  // 랭킹용 이번 주 XP
  await addXp(U.A, 120);
  await addXp(U.B, 500); // 비공개 1위
  await addXp(U.C, 80);
  await befriend(U.A, U.B);

  // 단어
  await addUserWords(U.W49, 49);
  await addUserWords(U.W50, 50);
  await addUserWords(U.B9, 9, 5);
  await addUserWords(U.B10, 10, 5);
  // 최장 연속 (말하기 제출 = 출석). S6: 30~25일 전(6일), S7: 30~24일 전(7일). 둘 다 지금은 끊김
  for (let d = 30; d >= 25; d--) await addSpeakingSet(U.S6, daysAgo(d));
  for (let d = 30; d >= 24; d--) await addSpeakingSet(U.S7, daysAgo(d));
  // 주간 XP (3주 전 주)
  await addXp(U.X299, 100, `(${W3} + interval '1 hour')`);
  await addXp(U.X299, 100, `(${W3} + interval '2 hours')`);
  await addXp(U.X299, 99, `(${W3} + interval '3 hours')`);
  await addXp(U.X300, 100, `(${W3} + interval '1 hour')`);
  await addXp(U.X300, 100, `(${W3} + interval '2 hours')`);
  await addXp(U.X300, 100, `(${W3} + interval '3 hours')`);
  await addXp(U.XB, 200, `(${W3} - interval '1 minute')`); // 앞 주 일요일 23:59 KST
  await addXp(U.XB, 200, `(${W3} + interval '1 minute')`); // 월요일 00:01 KST
  // 친구 5명
  for (const id of FRIENDS) await befriend(U.F, id);
  // 말하기 통과
  await addSpeakingSet(U.K19, daysAgo(2), 19, 1);
  await addSpeakingSet(U.K20, daysAgo(2), 20, 0);
  // 만점 세트
  await addSpellSet(U.P1, daysAgo(1), 3, 0);
  await addSpellSet(U.P0, daysAgo(1), 3, 1);
  // 올라운더
  await addWordSet(U.R, daysAgo(3));
  await addSquizSet(U.R, "quiz", daysAgo(3));
  await addSpeakingSet(U.R, daysAgo(2));
  await addBuildSet(U.R, daysAgo(2));
  await addSpellSet(U.R, daysAgo(1));
  await addWordSet(U.R4, daysAgo(3));
  await addSquizSet(U.R4, "quiz", daysAgo(3));
  await addSpeakingSet(U.R4, daysAgo(2));
  await addBuildSet(U.R4, daysAgo(2));
  // 오늘 4/4 (복습 대상 0 → 복습 완료, 새 단어·문장 퀴즈·말하기 오늘 마감)
  await addWordSet(U.T, TODAY);
  await addSquizSet(U.T, "quiz", TODAY);
  await addSpeakingSet(U.T, TODAY);

  fixedNow = (await one("select now()::text t")).t;
  Object.assign(before, await snapshot());

  await db.exec(sql(BG));
}, 180_000);

describe("적용 전후 불변 (랭킹·연속 출석·대시보드·XP)", () => {
  it("친구·전체 랭킹은 badge_key 만 더해지고 나머지(순위·동점·내 순위·키)는 같다", async () => {
    const after = await snapshot();
    for (const k of SNAP_USERS) {
      const b = before[k];
      const a = after[k];
      expect(stripBadge(a.friend)).toEqual(b.friend);
      expect(stripBadge(a.global)).toEqual(b.global);
      for (const e of a.friend.entries) expect(Object.keys(e).sort()).toEqual([...Object.keys(b.friend.entries[0]), "badge_key"].sort());
      for (const e of a.global.entries) expect(e).toHaveProperty("badge_key", null);
      expect(a.global.me).toHaveProperty("badge_key", null);
    }
  });

  it("ssong_streak·대시보드·XP 기록은 그대로", async () => {
    const after = await snapshot();
    for (const k of SNAP_USERS) {
      expect(after[k].streak).toEqual(before[k].streak);
      expect(after[k].streakToday).toEqual(before[k].streakToday);
      expect(after[k].dashboard).toEqual(before[k].dashboard);
      expect(after[k].xp).toEqual(before[k].xp);
    }
  });

  it("출석일 목록 함수와 ssong_streak 이 같은 기준을 쓴다 (S7 은 끊긴 연속 = 0)", async () => {
    expect((await one("select * from public.ssong_streak($1, now())", [U.S7])).streak).toBe(0);
    expect(await count("select count(*) c from public.ssong_attendance_days($1, now())", [U.S7])).toBe(7);
  });
});

describe("권한·응답 모양", () => {
  it("anon 은 배지 RPC 를 실행할 수 없다", async () => {
    for (const q of [
      "select public.ssong_sync_badges()",
      "select public.ssong_get_my_badges()",
      "select public.ssong_set_featured_badge('friend_1')",
      "select public.ssong_mark_badges_seen()",
    ]) {
      await expect(as(null, q, [], "anon")).rejects.toThrow(/permission denied/);
    }
  });

  it("authenticated 도 테이블은 직접 읽거나 쓸 수 없고 내부 함수는 실행할 수 없다", async () => {
    for (const q of [
      "select * from public.ssong_user_badges",
      "select * from public.ssong_badge_featured",
      `insert into public.ssong_user_badges (user_id, badge_key, earned_at) values ('${U.E}', 'friend_1', now())`,
      "select public.ssong_badge_keys()",
      `select * from public.ssong_badge_eval('${U.E}', now(), false)`,
      `select * from public.ssong_attendance_days('${U.E}', now())`,
    ]) {
      await expect(as(U.E, q)).rejects.toThrow(/permission denied/);
    }
    const rls = await rows(
      "select relname, relrowsecurity from pg_class where relname in ('ssong_user_badges', 'ssong_badge_featured')",
    );
    expect(rls).toHaveLength(2);
    for (const r of rls) expect(r.relrowsecurity).toBe(true);
    expect(await count("select count(*) c from pg_policies where tablename in ('ssong_user_badges', 'ssong_badge_featured')")).toBe(0);
  });

  it("로그인·가입 전에는 상태만 돌려준다", async () => {
    expect(await sync(null)).toEqual({ status: "not_authenticated" });
    expect(await sync(U.N)).toEqual({ status: "not_registered" });
    expect(await myBadges(U.N)).toEqual({ status: "not_registered" });
    expect(await setFeatured(U.N, null)).toEqual({ status: "not_registered" });
    expect(await markSeen(null)).toEqual({ status: "not_authenticated" });
  });

  it("허용 키는 화면 목록과 같은 28개·같은 순서이고, 목록 밖 키는 제약이 막는다", async () => {
    const keys = (await one("select public.ssong_badge_keys() k")).k;
    expect(keys).toEqual([...BADGE_KEYS]);
    expect(keys).toHaveLength(28);
    await expect(
      db.query("insert into public.ssong_user_badges (user_id, badge_key, earned_at) values ($1, 'nope', now())", [U.E]),
    ).rejects.toThrow(/ssong_user_badges_key_allowed/);
  });

  it("내 배지: 28개 전체, user_id 없음, 기록이 없으면 모두 잠김", async () => {
    const r = await myBadges(U.E);
    expect(Object.keys(r).sort()).toEqual(["badges", "earned_count", "featured", "status", "total"]);
    expect(r).toMatchObject({ status: "ok", total: 28, earned_count: 0, featured: null });
    expect(r.badges.map((b: any) => b.key)).toEqual([...BADGE_KEYS]);
    for (const b of r.badges) {
      expect(Object.keys(b).sort()).toEqual(["current", "earned", "earned_at", "is_new", "key", "target"]);
      expect(b.earned).toBe(false);
      expect(b.is_new).toBe(false);
    }
    expect(JSON.stringify(r)).not.toContain(U.E);
    expect(JSON.stringify(r)).not.toContain("user_id");
    expect(await sync(U.E)).toEqual({ status: "ok", new: [] });
  });
});

describe("배지 경계값", () => {
  it("학습 단어 49 → 없음, 50 → words_50", async () => {
    expect((await earnedKeys(U.W49)).has("words_50")).toBe(false);
    expect((await earnedKeys(U.W50)).has("words_50")).toBe(true);
    expect(await badgeOf(U.W49, "words_50")).toMatchObject({ earned: false, current: 49, target: 50 });
    expect(await badgeOf(U.W50, "words_200")).toMatchObject({ earned: false, current: 50, target: 200 });
  });

  it("상자 5 단어 9 → 없음, 10 → box5_10", async () => {
    expect((await earnedKeys(U.B9)).has("box5_10")).toBe(false);
    expect((await earnedKeys(U.B10)).has("box5_10")).toBe(true);
  });

  it("최장 연속 6일 → streak_3 만, 7일 → streak_7 (지금 연속이 끊겼어도). 획득 시각 = 7일째 0시 KST", async () => {
    const s6 = await earnedKeys(U.S6);
    expect(s6.has("streak_3")).toBe(true);
    expect(s6.has("streak_7")).toBe(false);
    expect(await badgeOf(U.S6, "streak_7")).toMatchObject({ current: 6, target: 7 });
    const s7 = await earnedKeys(U.S7);
    expect(s7.has("streak_7")).toBe(true);
    expect(s7.has("streak_14")).toBe(false);
    const ok = await one(
      `select earned_at = (${T0} - interval '24 days') as same from public.ssong_user_badges where user_id = $1 and badge_key = 'streak_7'`,
      [U.S7],
    );
    expect(ok.same).toBe(true);
  });

  it("한 주 XP 299 → 없음, 300 → week_300 (획득 시각 = 300을 넘긴 기록), 주 경계로 나뉜 400 → 없음", async () => {
    expect((await earnedKeys(U.X299)).has("week_300")).toBe(false);
    expect((await earnedKeys(U.X300)).has("week_300")).toBe(true);
    const ok = await one(
      `select earned_at = (${W3} + interval '3 hours') as same from public.ssong_user_badges where user_id = $1 and badge_key = 'week_300'`,
      [U.X300],
    );
    expect(ok.same).toBe(true);
    expect((await earnedKeys(U.XB)).has("week_300")).toBe(false);
    expect(await badgeOf(U.XB, "week_300")).toMatchObject({ current: 200, target: 300 });
  });

  it("친구 5명 → friend_1·friend_5, 한 명을 지워도 유지된다", async () => {
    const k = await earnedKeys(U.F);
    expect(k.has("friend_1") && k.has("friend_5")).toBe(true);
    const removed = await rpc(U.F, "select public.ssong_remove_friend($1) r", ["userFR0"]);
    expect(removed.status).toBe("ok");
    expect(await sync(U.F)).toEqual({ status: "ok", new: [] });
    expect(await badgeOf(U.F, "friend_5")).toMatchObject({ earned: true, current: 4, target: 5 });
  });

  it("말하기 통과 19 → speak_first 만, 20 → speak_20 (문장 단위)", async () => {
    const k19 = await earnedKeys(U.K19);
    expect(k19.has("speak_first")).toBe(true);
    expect(k19.has("speak_20")).toBe(false);
    expect((await earnedKeys(U.K20)).has("speak_20")).toBe(true);
  });

  it("만점 세트: 모두 정답이면 perfect_1, 하나라도 틀리면 없음(철자 첫 완료는 둘 다)", async () => {
    const p1 = await earnedKeys(U.P1);
    const p0 = await earnedKeys(U.P0);
    expect(p1.has("perfect_1")).toBe(true);
    expect(p0.has("perfect_1")).toBe(false);
    expect(p1.has("spell_first") && p0.has("spell_first")).toBe(true);
  });

  it("올라운더: 다섯 활동 모두 → all_rounder, 넷 → 진행 4/5", async () => {
    expect((await earnedKeys(U.R)).has("all_rounder")).toBe(true);
    expect((await earnedKeys(U.R4)).has("all_rounder")).toBe(false);
    expect(await badgeOf(U.R4, "all_rounder")).toMatchObject({ current: 4, target: 5 });
  });

  it("오늘의 학습 4/4 이면 동기화 때 today_all", async () => {
    const tp = await rpc(U.T, "select public.ssong_get_today_progress() r");
    expect(tp.all_done).toBe(true);
    expect((await earnedKeys(U.T)).has("today_all")).toBe(true);
    // 4/4 가 아닌 사용자는 없음
    expect((await earnedKeys(U.R4)).has("today_all")).toBe(false);
  });

  it("다른 사용자의 기록은 반영되지 않는다 (E 는 여전히 0개)", async () => {
    expect(await sync(U.E)).toEqual({ status: "ok", new: [] });
    expect((await myBadges(U.E)).earned_count).toBe(0);
  });
});

describe("동기화 멱등성·NEW·대표 배지", () => {
  it("두 번 불러도 중복이 없고 두 번째는 new 가 비어 있다. 처음 받은 배지는 NEW", async () => {
    const first = await sync(U.K20);
    // K20 은 위에서 이미 동기화됐다 → 새로 받은 것 없음
    expect(first).toEqual({ status: "ok", new: [] });
    const fresh = "30000000-0000-4000-8000-000000000001";
    await db.query("insert into auth.users (id) values ($1)", [fresh]);
    await db.query("insert into public.ssong_profiles (user_id, nickname) values ($1, 'fresh')", [fresh]);
    await addSpellSet(fresh, daysAgo(1), 2, 0);
    const a = await sync(fresh);
    expect(a.new.map((n: any) => n.key)).toEqual(["spell_first", "perfect_1"]);
    expect(JSON.stringify(a)).not.toContain(fresh);
    const b = await sync(fresh);
    expect(b).toEqual({ status: "ok", new: [] });
    expect(await count("select count(*) c from public.ssong_user_badges where user_id = $1", [fresh])).toBe(2);
    const r = await myBadges(fresh);
    expect(r.earned_count).toBe(2);
    expect(r.badges.filter((x: any) => x.is_new).map((x: any) => x.key)).toEqual(["spell_first", "perfect_1"]);
    expect(await markSeen(fresh)).toEqual({ status: "ok", updated: 2 });
    expect((await myBadges(fresh)).badges.filter((x: any) => x.is_new)).toHaveLength(0);
    expect(await markSeen(fresh)).toEqual({ status: "ok", updated: 0 });
  });

  it("대표 배지: 미획득·모르는 키는 거절, 획득한 배지는 설정, null 은 해제", async () => {
    await sync(U.A);
    expect(await setFeatured(U.A, "streak_100")).toEqual({ status: "not_earned" });
    expect(await setFeatured(U.A, "nope")).toEqual({ status: "invalid_badge" });
    expect(await setFeatured(U.A, "friend_1")).toEqual({ status: "ok", featured: "friend_1" });
    expect((await myBadges(U.A)).featured).toBe("friend_1");
    expect(await setFeatured(U.A, null)).toEqual({ status: "ok", featured: null });
    expect((await myBadges(U.A)).featured).toBeNull();
    expect(await setFeatured(U.A, "friend_1")).toEqual({ status: "ok", featured: "friend_1" });
    // 다른 사용자의 대표 배지는 바뀌지 않는다
    expect((await myBadges(U.C)).featured).toBeNull();
  });

  it("랭킹: 대표 배지가 친구·전체 랭킹 항목에 붙고, 비공개 사용자의 것은 전체 랭킹에 나오지 않는다", async () => {
    await sync(U.B);
    expect(await setFeatured(U.B, "friend_1")).toMatchObject({ status: "ok" });

    // A 의 친구 랭킹: B(비공개여도 친구 랭킹에는 보인다) 와 A 둘 다 badge_key
    const fr = await friendRanking(U.A);
    expect(fr.entries.map((e: any) => [e.nickname, e.badge_key])).toEqual([
      ["userB", "friend_1"],
      ["userA", "friend_1"],
    ]);
    expect(JSON.stringify(fr)).not.toContain("user_id");

    // C 가 보는 전체 랭킹: B 는 없고(비공개), A 는 badge_key 가 있다. 배지 없는 C 는 null
    const gr = await globalRanking(U.C);
    expect(gr.entries.some((e: any) => e.nickname === "userB")).toBe(false);
    expect(gr.entries.find((e: any) => e.nickname === "userA").badge_key).toBe("friend_1");
    expect(gr.entries.find((e: any) => e.nickname === "userC").badge_key).toBeNull();
    expect(gr.me.badge_key).toBeNull();
    expect(JSON.stringify(gr)).not.toContain(U.B);
    expect(JSON.stringify(gr)).not.toContain("user_id");
    // 비공개 B 가 자기 전체 랭킹을 보면 me 에만 본인 배지가 있다
    const grB = await globalRanking(U.B);
    expect(grB.me.badge_key).toBe("friend_1");
    expect(grB.entries.some((e: any) => e.nickname === "userB")).toBe(false);

    // 대표 배지를 설정해도 순위·나머지 값은 적용 전과 같다
    const fixedA = (await one("select public.ssong_global_ranking($1, $2::timestamptz) r", [U.C, fixedNow])).r;
    expect(stripBadge(fixedA)).toEqual(before.C.global);
  });
});

describe("실제 흐름", () => {
  it("철자 쓰기를 RPC 로 끝까지 풀고 동기화하면 spell_first·perfect_1 을 받는다", async () => {
    const start = await rpc(U.Q, "select public.ssong_start_spelling() r");
    expect(start.status).toBe("ok");
    const items = (await one("select items from public.ssong_spell_sessions where id = $1", [start.session_id])).items;
    for (const [i, item] of (items as any[]).entries()) {
      const r = await rpc(U.Q, "select public.ssong_answer_spelling($1, $2, $3) r", [start.session_id, i + 1, item.word]);
      expect(r.correct).toBe(true);
    }
    const fin = await rpc(U.Q, "select public.ssong_finish_spelling($1) r", [start.session_id]);
    expect(fin.completed).toBe(true);
    const s = await sync(U.Q);
    expect(s.new.map((n: any) => n.key)).toEqual(["spell_first", "perfect_1"]);
    const at = await one(
      "select b.earned_at = p.submitted_at as same from public.ssong_user_badges b join public.ssong_spell_sessions p on p.id = $2 where b.user_id = $1 and b.badge_key = 'spell_first'",
      [U.Q, start.session_id],
    );
    expect(at.same).toBe(true);
  });
});
