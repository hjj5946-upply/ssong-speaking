// M5-B 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음): 닉네임 변경·쿨다운, 아바타, 랭킹 avatar_key
// Supabase 흉내는 friends.db.test.ts 와 같다. M5-B 직전까지 적용 → 기존 프로필·친구·XP 를 만들고 → M5-B 적용.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIG_DIR = join(__dirname, "..", "migrations");
const PI = "20261216000000_ssong_profile_identity.sql";
const DAY_MS = 86400e3;

// A: 닉네임 변경·아바타 주인공, B: A 의 친구(랭킹·친구 삭제 영향 확인), C: 닉네임 중복 상대, D: 가입 안 함
const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  C: "cccccccc-0000-4000-8000-000000000003",
  D: "dddddddd-0000-4000-8000-000000000004",
} as const;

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
const changeNickname = (uid: string | null, nickname: string | null) =>
  rpc(uid, "select public.ssong_change_nickname($1) r", [nickname]);
const setAvatar = (uid: string | null, key: string | null) => rpc(uid, "select public.ssong_set_avatar($1) r", [key]);
const ranking = (uid: string | null) => rpc(uid, "select public.ssong_get_weekly_ranking() r");
const removeFriend = (uid: string | null, nickname: string) =>
  rpc(uid, "select public.ssong_remove_friend($1) r", [nickname]);
const profileOf = (uid: string) =>
  one("select nickname, avatar_key, nickname_changed_at from public.ssong_profiles where user_id=$1", [uid]);
/** 마지막 변경 시각을 과거로 옮겨 시간 경과를 흉내 낸다 (쿨다운 경계 시험) */
const setChangedAt = (uid: string, at: Date | null) =>
  db.query("update public.ssong_profiles set nickname_changed_at=$2 where user_id=$1", [uid, at]);

let rankingBefore: any = null;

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
  for (const f of files.filter((f) => f < PI)) await db.exec(sql(f));

  // 적용 전에 가입(기존 사용자) → avatar_key 가 기본값으로 채워지는지 확인한다
  for (const [k, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id) values ($1)", [id]);
    if (k === "D") continue; // 가입(프로필) 안 한 사용자
    await db.query("insert into public.ssong_user_settings (user_id, lang, purpose, level) values ($1,'en','daily',0)", [
      id,
    ]);
    expect(await rpc(id, "select public.ssong_register($1) r", [`user${k}`])).toBe("ok");
  }

  // A - B 친구 + A 의 XP 한 건 (랭킹 응답 비교용)
  await db.query(
    "insert into public.ssong_friendships (user_id, friend_id) values ($1,$2), ($2,$1)",
    [U.A, U.B],
  );
  const sid = (
    await one(
      "insert into public.ssong_study_sessions (user_id, word_ids, lang, level, purpose, quiz, created_at, submitted_at) values ($1,'{}','en',0,'daily','[]', now(), now()) returning id",
      [U.A],
    )
  ).id;
  await db.query("insert into public.ssong_xp_events (user_id, session_id, kind, xp) values ($1,$2,'set_bonus',20)", [
    U.A,
    sid,
  ]);

  rankingBefore = await ranking(U.A);

  await db.exec(sql(PI));
  for (const f of files.filter((f) => f > PI)) await db.exec(sql(f));
}, 120_000);

describe("규칙 함수", () => {
  it("닉네임 규칙은 한 곳에서만 본다 (가입·변경이 같은 함수를 쓴다)", async () => {
    const valid = async (n: string | null) => (await one("select public.ssong_nickname_valid($1) v", [n])).v;
    expect(await valid("쏭이")).toBe(true);
    expect(await valid("  쏭이  ")).toBe(true); // 앞뒤 공백 제거 후 판단
    expect(await valid("a")).toBe(false); // 1자
    expect(await valid("ab")).toBe(true); // 2자
    expect(await valid("abcdefghijkl")).toBe(true); // 12자
    expect(await valid("abcdefghijklm")).toBe(false); // 13자
    expect(await valid("쏭 이")).toBe(false); // 가운데 공백
    expect(await valid("쏭이!")).toBe(false);
    expect(await valid("ㄱㄴ")).toBe(false); // 완성형이 아닌 한글
    expect(await valid(null)).toBe(false);
    expect(await valid("")).toBe(false);
    expect((await one("select public.ssong_nickname_normalize($1) n", ["  쏭이  "])).n).toBe("쏭이");
  });

  it("쿨다운·아바타 목록은 교체 단위 함수에 있다", async () => {
    expect((await one("select public.ssong_nickname_cooldown()::text c")).c).toContain("7 days");
    expect((await one("select public.ssong_avatar_keys() k")).k).toEqual([
      "a01", "a02", "a03", "a04", "a05", "a06", "a07", "a08", "a09", "a10", "a11", "a12",
    ]);
  });

  it("규칙 함수는 모두 내부 전용 (authenticated 실행 불가)", async () => {
    for (const q of [
      "select public.ssong_nickname_valid('쏭이')",
      "select public.ssong_nickname_normalize('쏭이')",
      "select public.ssong_nickname_cooldown()",
      "select public.ssong_avatar_keys()",
      `select public.ssong_weekly_ranking('${U.A}', now())`,
    ]) {
      await expect(as(U.A, q), q).rejects.toThrow(/permission denied/);
    }
  });
});

describe("기존 데이터", () => {
  it("적용 전에 가입한 사용자도 avatar_key 가 기본값 'a01', nickname_changed_at 은 null", async () => {
    expect(await count("select count(*) c from public.ssong_profiles where avatar_key='a01'")).toBe(3);
    expect(await count("select count(*) c from public.ssong_profiles where nickname_changed_at is null")).toBe(3);
    const p = await profileOf(U.A);
    expect([p.nickname, p.avatar_key, p.nickname_changed_at]).toEqual(["userA", "a01", null]);
  });

  it("닉네임·친구·XP 는 그대로", async () => {
    expect(await count("select count(*) c from public.ssong_friendships")).toBe(2);
    expect(await count("select sum(xp) c from public.ssong_xp_events")).toBe(20);
  });
});

describe("닉네임 변경 ssong_change_nickname", () => {
  it("비로그인·미가입", async () => {
    expect((await changeNickname(null, "새이름")).status).toBe("not_authenticated");
    expect((await changeNickname(U.D, "새이름")).status).toBe("not_registered");
  });

  it("형식 위반: 길이·문자·null (가입과 같은 규칙)", async () => {
    for (const bad of ["a", "", "   ", "abcdefghijklm", "쏭 이", "쏭이!", "ㄱㄴ", null]) {
      expect((await changeNickname(U.A, bad)).status, String(bad)).toBe("invalid_nickname");
    }
    expect((await profileOf(U.A)).nickname).toBe("userA");
  });

  it("같은 닉네임이면 same_nickname (쿨다운을 쓰지 않는다)", async () => {
    expect((await changeNickname(U.A, "userA")).status).toBe("same_nickname");
    expect((await changeNickname(U.A, "  userA  ")).status).toBe("same_nickname");
    expect((await profileOf(U.A)).nickname_changed_at).toBeNull();
  });

  it("대소문자 무시 중복: 다른 사람 닉네임은 거절", async () => {
    expect((await changeNickname(U.A, "userC")).status).toBe("nickname_taken");
    expect((await changeNickname(U.A, "USERC")).status).toBe("nickname_taken");
    expect((await changeNickname(U.A, "userc")).status).toBe("nickname_taken");
    expect((await profileOf(U.A)).nickname).toBe("userA");
  });

  it("첫 변경은 즉시 가능 (nickname_changed_at 이 null)", async () => {
    const r = await changeNickname(U.A, "쏭이");
    expect(r.status).toBe("ok");
    expect(r.nickname).toBe("쏭이");
    const p = await profileOf(U.A);
    expect(p.nickname).toBe("쏭이");
    expect(p.nickname_changed_at).not.toBeNull();
    // next_change_at = 지금 + 7일
    const next = Date.parse(r.next_change_at);
    expect(next - p.nickname_changed_at.getTime()).toBe(7 * DAY_MS);
  });

  it("바로 또 바꾸면 cooldown + 다음 변경 가능 시각", async () => {
    const r = await changeNickname(U.A, "쏭이둘");
    expect(r.status).toBe("cooldown");
    const changedAt = (await profileOf(U.A)).nickname_changed_at.getTime();
    expect(Date.parse(r.next_change_at) - changedAt).toBe(7 * DAY_MS);
    expect((await profileOf(U.A)).nickname).toBe("쏭이");
  });

  it("쿨다운 경계: 6일 23시간 59분은 거절, 정확히 7일이면 허용", async () => {
    const now = Date.now();
    await setChangedAt(U.A, new Date(now - (7 * DAY_MS - 60_000)));
    expect((await changeNickname(U.A, "쏭이둘")).status).toBe("cooldown");
    expect((await profileOf(U.A)).nickname).toBe("쏭이");

    await setChangedAt(U.A, new Date(now - 7 * DAY_MS - 1000));
    expect((await changeNickname(U.A, "쏭이둘")).status).toBe("ok");
    expect((await profileOf(U.A)).nickname).toBe("쏭이둘");
  });

  it("쿨다운 중에는 중복 여부가 새지 않는다 (nickname_taken 보다 cooldown 이 먼저)", async () => {
    // 방금 바꿨으므로 쿨다운 중이다. 남의 닉네임을 넣어도 cooldown 으로 답한다
    expect((await changeNickname(U.A, "userC")).status).toBe("cooldown");
  });

  it("대소문자만 바꾸는 것도 변경으로 본다 (내 닉네임이므로 nickname_taken 아님)", async () => {
    await setChangedAt(U.B, null);
    expect((await changeNickname(U.B, "USERB")).status).toBe("ok");
    expect((await profileOf(U.B)).nickname).toBe("USERB");
  });

  it("authenticated 는 프로필을 직접 고칠 수 없다 (RPC 로만)", async () => {
    for (const q of [
      `update public.ssong_profiles set nickname = '해킹' where user_id = '${U.A}'`,
      `update public.ssong_profiles set nickname_changed_at = null where user_id = '${U.A}'`,
      `update public.ssong_profiles set avatar_key = 'a12' where user_id = '${U.A}'`,
      `update public.ssong_profiles set avatar_key = 'a12' where user_id = '${U.C}'`,
    ]) {
      await expect(as(U.A, q), q).rejects.toThrow(/permission denied/);
    }
    // 남의 프로필은 조회도 안 된다 (기존 RLS 그대로)
    expect(await as(U.A, "select user_id from public.ssong_profiles")).toEqual([{ user_id: U.A }]);
  });
});

describe("아바타 ssong_set_avatar", () => {
  it("비로그인·미가입", async () => {
    expect((await setAvatar(null, "a02")).status).toBe("not_authenticated");
    expect((await setAvatar(U.D, "a02")).status).toBe("not_registered");
  });

  it("허용 목록 밖 값은 거절하고 저장하지 않는다", async () => {
    for (const bad of ["a00", "a13", "a99", "A01", "a1", "", "   ", "a01; drop table", null]) {
      expect((await setAvatar(U.A, bad)).status, String(bad)).toBe("invalid_avatar");
    }
    expect((await profileOf(U.A)).avatar_key).toBe("a01");
  });

  it("허용 목록 12개는 모두 저장된다 (앞뒤 공백 허용)", async () => {
    for (const key of ["a01", "a02", "a03", "a04", "a05", "a06", "a07", "a08", "a09", "a10", "a11", "a12"]) {
      expect(await setAvatar(U.A, key)).toEqual({ status: "ok", avatar_key: key });
      expect((await profileOf(U.A)).avatar_key).toBe(key);
    }
    expect(await setAvatar(U.A, "  a05  ")).toEqual({ status: "ok", avatar_key: "a05" });
    expect((await profileOf(U.A)).avatar_key).toBe("a05");
  });

  it("본인 행만 바뀐다 (다른 사용자를 지정할 수단이 없다)", async () => {
    await setAvatar(U.A, "a07");
    expect((await profileOf(U.A)).avatar_key).toBe("a07");
    expect((await profileOf(U.B)).avatar_key).toBe("a01");
    expect((await profileOf(U.C)).avatar_key).toBe("a01");
  });

  it("열 제약도 허용 목록을 쓴다 (RPC 를 우회해도 막힌다)", async () => {
    await expect(
      db.query("update public.ssong_profiles set avatar_key='a13' where user_id=$1", [U.A]),
    ).rejects.toThrow(/ssong_profiles_avatar_key_allowed/);
    await expect(
      db.query("update public.ssong_profiles set avatar_key=null where user_id=$1", [U.A]),
    ).rejects.toThrow(/null value|not-null/i);
  });

  it("닉네임 변경과 아바타는 서로 영향이 없다 (쿨다운 중에도 아바타는 바꿀 수 있다)", async () => {
    await setChangedAt(U.A, new Date());
    expect((await changeNickname(U.A, "다른이름")).status).toBe("cooldown");
    expect((await setAvatar(U.A, "a10")).status).toBe("ok");
    expect((await profileOf(U.A)).avatar_key).toBe("a10");
  });
});

describe("랭킹 응답", () => {
  it("entries 에 avatar_key 가 들어가고, 기존 필드·집계·정렬은 그대로", async () => {
    const after = await ranking(U.A);
    expect(after.status).toBe("ok");
    // 기존 최상위 필드가 그대로 (friend_limit 은 M5-A, 값·개수 동일)
    expect(Object.keys(after).sort()).toEqual(Object.keys(rankingBefore).sort());
    expect([after.week_start, after.friend_count, after.friend_limit]).toEqual([
      rankingBefore.week_start,
      rankingBefore.friend_count,
      rankingBefore.friend_limit,
    ]);
    // 항목에 avatar_key 만 더해졌다
    const keysBefore = Object.keys(rankingBefore.entries[0]).sort();
    const keysAfter = Object.keys(after.entries[0]).sort();
    // (뒤 마이그레이션까지 적용한 상태라 M10-B 의 badge_key 도 함께 있다. 추가만)
    expect(keysAfter).toEqual([...keysBefore, "avatar_key", "badge_key"].sort());
    // 순서(XP 내림차순 → 닉네임)와 XP·연속 출석·is_me 는 그대로
    expect(after.entries.map((e: any) => [e.rank, e.xp, e.streak, e.is_me])).toEqual(
      rankingBefore.entries.map((e: any) => [e.rank, e.xp, e.streak, e.is_me]),
    );
    // user_id 같은 개인정보는 없다
    for (const e of after.entries) {
      expect(Object.keys(e).sort()).toEqual(["avatar_key", "badge_key", "is_me", "nickname", "rank", "streak", "xp"]);
    }
  });

  it("각 사람의 아바타가 그대로 실려 온다 (나 + 내 친구만)", async () => {
    await setAvatar(U.A, "a04");
    await setAvatar(U.B, "a11");
    const r = await ranking(U.A);
    const byNickname = Object.fromEntries(r.entries.map((e: any) => [e.nickname, e.avatar_key]));
    expect(byNickname[(await profileOf(U.A)).nickname]).toBe("a04");
    expect(byNickname[(await profileOf(U.B)).nickname]).toBe("a11");
    // C 는 친구가 아니므로 응답에 없다
    expect(r.entries.map((e: any) => e.nickname)).not.toContain("userC");
  });

  it("닉네임을 바꾸면 랭킹과 친구 삭제에 바로 반영된다", async () => {
    await setChangedAt(U.A, null);
    expect((await changeNickname(U.A, "새이름")).status).toBe("ok");

    // 랭킹에 새 닉네임이 보인다 (A 와 B 양쪽에서)
    expect((await ranking(U.A)).entries.map((e: any) => e.nickname)).toContain("새이름");
    expect((await ranking(U.B)).entries.map((e: any) => e.nickname)).toContain("새이름");

    // 친구 삭제는 닉네임으로 상대를 찾는다 → 새 닉네임으로는 되고, 옛 닉네임으로는 안 된다
    expect((await removeFriend(U.B, "쏭이둘")).status).toBe("not_found");
    expect((await removeFriend(U.B, "새이름"))).toEqual({ status: "ok", nickname: "새이름" });
    expect(await count("select count(*) c from public.ssong_friendships")).toBe(0);
  });
});
