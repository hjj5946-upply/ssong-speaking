// M7-A 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음): 전체 랭킹 + 랭킹 공개 설정
// Supabase 흉내는 profile.db.test.ts 와 같다. M7-A 직전까지 적용 → 기존 사용자·친구·XP 를 만들고 → M7-A 적용.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIG_DIR = join(__dirname, "..", "migrations");
const GR = "20261218000000_ssong_global_ranking.sql";

// A: 나(공개), B: A 의 친구, C: 1위(공개), H: 비공개(XP 최상위), Z: XP 0, W: 주 경계 확인,
// L: 꼴찌(50위 밖에서 보는 나), T1·T2: XP 동점(시각 차이), N1·N2: XP·시각 동점(닉네임 차이), D: 가입 안 함
const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  C: "cccccccc-0000-4000-8000-000000000003",
  D: "dddddddd-0000-4000-8000-000000000004",
  H: "0abc0abc-0000-4000-8000-000000000005",
  Z: "eeeeeeee-0000-4000-8000-000000000006",
  W: "ffffffff-0000-4000-8000-000000000007",
  L: "11111111-0000-4000-8000-000000000008",
  T1: "22222222-0000-4000-8000-000000000009",
  T2: "33333333-0000-4000-8000-000000000010",
  N1: "44444444-0000-4000-8000-000000000011",
  N2: "55555555-0000-4000-8000-000000000012",
} as const;

/** 같은 XP 를 가진 들러리. 상위 50명 제한을 넘기기 위해 넉넉히 만든다 */
const BULK = 55;
const bulkId = (i: number) => `9${String(i).padStart(7, "0")}-0000-4000-8000-00000000${String(1000 + i)}`;
const bulkNick = (i: number) => `u${String(i).padStart(2, "0")}`;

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
const friendRanking = (uid: string | null) => rpc(uid, "select public.ssong_get_weekly_ranking() r");
const globalRanking = (uid: string | null) => rpc(uid, "select public.ssong_get_global_ranking() r");
const getPublic = (uid: string | null) => rpc(uid, "select public.ssong_get_ranking_public() r");
const setPublic = (uid: string | null, value: boolean | null) =>
  rpc(uid, "select public.ssong_set_ranking_public($1) r", [value]);

/** XP 한 건 = 세션 한 개 (xp_events 는 (session_id, kind) 가 유니크) */
async function addXp(uid: string, xp: number, at?: string) {
  const when = at ?? "now()";
  const sid = (
    await one(
      `insert into public.ssong_study_sessions (user_id, word_ids, lang, level, purpose, quiz, created_at, submitted_at)
       values ($1,'{}','en',0,'daily','[]', ${when}, ${when}) returning id`,
      [uid],
    )
  ).id;
  await db.query(
    `insert into public.ssong_xp_events (user_id, session_id, kind, xp, created_at) values ($1,$2,'set_bonus',$3, ${when})`,
    [uid, sid, xp],
  );
}

/** jsonb 응답 어딘가에 금지된 키나 값이 들어 있는지 (user_id 노출 확인용) */
function collect(value: unknown, keys: string[] = [], values: string[] = []) {
  if (Array.isArray(value)) {
    for (const v of value) collect(v, keys, values);
  } else if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      keys.push(k);
      collect(v, keys, values);
    }
  } else if (typeof value === "string") {
    values.push(value);
  }
  return { keys, values };
}

const rankOf = (ranking: any, nickname: string) =>
  ranking.entries.find((e: any) => e.nickname === nickname)?.rank ?? null;
/** 주어진 닉네임들을 그 랭킹에서의 순서대로 (목록에 없는 닉네임은 뺀다) */
const orderOf = (entries: any[], nicknames: string[]) =>
  entries
    .filter((e) => nicknames.includes(e.nickname))
    .sort((a, b) => a.rank - b.rank)
    .map((e) => e.nickname);

let friendBefore: any = null;
let friendAfter: any = null;
let weekStart = "";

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
  for (const f of files.filter((f) => f < GR)) await db.exec(sql(f));

  // 적용 전에 가입한 사용자(ranking_public 열이 기본값으로 채워지는지 확인한다)
  for (const [k, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id) values ($1)", [id]);
    if (k === "D") continue; // 가입(프로필) 안 한 사용자
    await db.query("insert into public.ssong_user_settings (user_id, lang, purpose, level) values ($1,'en','daily',0)", [
      id,
    ]);
    expect(await rpc(id, "select public.ssong_register($1) r", [`user${k}`])).toBe("ok");
  }

  // A - B 친구 + A·B 의 XP (적용 전후 친구 랭킹 응답 비교용)
  await db.query("insert into public.ssong_friendships (user_id, friend_id) values ($1,$2), ($2,$1)", [U.A, U.B]);
  await addXp(U.A, 20);
  await addXp(U.B, 10);
  friendBefore = await friendRanking(U.A);

  // ── M7-A 적용 ──
  await db.exec(sql(GR));
  for (const f of files.filter((f) => f > GR)) await db.exec(sql(f));

  // 응답이 그대로인지 보려면 데이터가 같은 상태에서 바로 다시 읽어야 한다
  friendAfter = await friendRanking(U.A);

  // 전체 랭킹 확인용 데이터
  weekStart = (
    await one("select (public.ssong_week_start(now()) at time zone 'Asia/Seoul')::date::text w")
  ).w;
  await addXp(U.C, 150);
  await addXp(U.H, 500);
  await setPublic(U.H, false); // H 는 비공개
  await addXp(U.T1, 50, "now() - interval '2 hours'");
  await addXp(U.T2, 50, "now() - interval '1 hour'"); // 같은 XP, 늦게 도달 → T1 보다 아래
  await addXp(U.N1, 40, "now() - interval '3 hours'");
  await addXp(U.N2, 40, "now() - interval '3 hours'"); // XP·시각까지 같음 → 닉네임 순
  // W: 주 시작 1초 전 XP 는 안 세고, 주 시작 정각 XP 는 센다
  await addXp(U.W, 999, "public.ssong_week_start(now()) - interval '1 second'");
  await addXp(U.W, 3, "public.ssong_week_start(now())");
  await addXp(U.L, 1);
  // Z 는 XP 없음
  for (let i = 1; i <= BULK; i += 1) {
    const id = bulkId(i);
    await db.query("insert into auth.users (id) values ($1)", [id]);
    await db.query("insert into public.ssong_profiles (user_id, nickname) values ($1,$2)", [id, bulkNick(i)]);
    await addXp(id, 5);
  }
  // 동점 규칙 비교용: T1·T2·N1·N2 도 A 의 친구로 둔다 (친구 랭킹과 전체 랭킹에 같은 사람이 나오게)
  for (const id of [U.T1, U.T2, U.N1, U.N2]) {
    await db.query("insert into public.ssong_friendships (user_id, friend_id) values ($1,$2), ($2,$1)", [U.A, id]);
  }
}, 180_000);

// 기대 순위: C 1 / T1 2 / T2 3 / N1 4 / N2 5 / A 6 / B 7 / 들러리 8~62 / W 63 / L 64 (H 는 비공개라 빠짐, Z 는 XP 0)
const TOTAL = 7 + BULK + 2;
const LAST_RANK = TOTAL;

describe("기존 데이터·기존 기능", () => {
  it("적용 전에 가입한 사용자도 ranking_public 이 기본값 true", async () => {
    expect(await count("select count(*) c from public.ssong_profiles")).toBe(11 + BULK);
    expect(await count("select count(*) c from public.ssong_profiles where ranking_public")).toBe(10 + BULK);
    expect(await count("select count(*) c from public.ssong_profiles where not ranking_public")).toBe(1); // H
  });

  it("친구 랭킹 응답은 글자 하나까지 그대로 (집계·정렬·필드 불변)", () => {
    // 뒤 마이그레이션(M10-B)이 항목에 대표 배지 badge_key 를 더했다(추가만). 그것을 빼면 글자 하나까지 같다
    expect(friendAfter.entries.every((e: any) => e.badge_key === null)).toBe(true);
    const stripped = {
      ...friendAfter,
      entries: friendAfter.entries.map(({ badge_key: _b, ...rest }: any) => rest), // eslint-disable-line @typescript-eslint/no-unused-vars
    };
    expect(stripped).toEqual(friendBefore);
    expect(friendBefore.entries.map((e: any) => [e.rank, e.nickname, e.xp])).toEqual([
      [1, "userA", 20],
      [2, "userB", 10],
    ]);
    expect(friendBefore.friend_count).toBe(1);
    expect(friendBefore.friend_limit).toBe(30);
  });

  it("친구 랭킹은 친구만 본다 (전체 랭킹 상위권이 섞이지 않는다)", async () => {
    const r = await friendRanking(U.A);
    expect(r.entries.map((e: any) => e.nickname).sort()).toEqual(
      ["userA", "userB", "userN1", "userN2", "userT1", "userT2"].sort(),
    );
    expect(r.friend_count).toBe(5);
  });

  it("XP·닉네임·친구 행은 그대로 (열 기본값 외 데이터 변경 없음)", async () => {
    expect(await count("select count(*) c from public.ssong_profiles where nickname='userA'")).toBe(1);
    expect(await count("select count(*) c from public.ssong_friendships where user_id=$1", [U.A])).toBe(5);
    expect(await count("select sum(xp) c from public.ssong_xp_events where user_id=$1", [U.A])).toBe(20);
  });
});

describe("전체 랭킹 목록", () => {
  it("상위 50명만 내려보내고, 대상 인원 수는 따로 알려 준다", async () => {
    const r = await globalRanking(U.A);
    expect(r.status).toBe("ok");
    expect(r.entries).toHaveLength(50);
    expect(r.total_ranked).toBe(TOTAL);
    expect(r.week_start).toBe(weekStart);
    expect(r.entries.map((e: any) => e.rank)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  });

  it("줄마다 순위·닉네임·아바타·주간 XP·연속 출석·본인 여부만 담는다", async () => {
    const r = await globalRanking(U.A);
    const top = r.entries[0];
    // badge_key 는 M10-B 가 더한 대표 배지(추가만)
    expect(Object.keys(top).sort()).toEqual(["avatar_key", "badge_key", "is_me", "nickname", "rank", "streak", "weekly_xp"]);
    expect([top.rank, top.nickname, top.weekly_xp, top.avatar_key, top.is_me]).toEqual([1, "userC", 150, "a01", false]);
    expect(typeof top.streak).toBe("number");
  });

  it("XP 가 0 인 사용자는 목록·대상 인원에서 빠진다", async () => {
    const r = await globalRanking(U.A);
    expect(rankOf(r, "userZ")).toBeNull();
    // 대상 인원 = XP > 0 인 공개 사용자 수 (Z 를 뺀 수)
    expect(r.total_ranked).toBe(TOTAL);
  });

  it("주간 경계: 월요일 0시(KST) 이전 XP 는 안 세고, 정각 XP 는 센다", async () => {
    const r = await globalRanking(U.W);
    expect(r.me.weekly_xp).toBe(3); // 999(주 시작 1초 전) 는 빠지고 3(주 시작 정각) 만
    expect(r.me.rank).toBe(TOTAL - 1); // W = 63위, L(1 XP) 뒤
  });

  it("응답 어디에도 user_id 가 없다", async () => {
    const { keys, values } = collect(await globalRanking(U.A));
    expect(keys).not.toContain("user_id");
    expect(keys.filter((k) => k.includes("user") || k.includes("uid"))).toEqual([]);
    for (const id of Object.values(U)) expect(values).not.toContain(id);
  });
});

describe("내 순위", () => {
  it("목록 안에 있으면 내 줄이 is_me 로 표시되고 me.rank 와 같다", async () => {
    const r = await globalRanking(U.A);
    const mine = r.entries.filter((e: any) => e.is_me);
    expect(mine).toHaveLength(1);
    expect(mine[0].rank).toBe(6);
    expect(r.me.rank).toBe(6);
    expect(r.me.weekly_xp).toBe(20);
    expect(r.me.nickname).toBe("userA");
    expect(r.me.public).toBe(true);
  });

  it("50위 밖이면 목록에 내가 없고 me.rank 로만 알려 준다", async () => {
    const r = await globalRanking(U.L);
    expect(r.entries.some((e: any) => e.is_me)).toBe(false);
    expect(r.me.rank).toBe(LAST_RANK);
    expect(r.me.weekly_xp).toBe(1);
    expect(r.me.nickname).toBe("userL");
  });

  it("이번 주 XP 가 없으면 순위가 null", async () => {
    const r = await globalRanking(U.Z);
    expect(r.me.rank).toBeNull();
    expect(r.me.weekly_xp).toBe(0);
    expect(r.me.public).toBe(true);
  });

  it("me 에 담기는 것도 순위·XP·연속 출석·닉네임·아바타·공개 여부뿐이다", async () => {
    const r = await globalRanking(U.A);
    expect(Object.keys(r.me).sort()).toEqual(["avatar_key", "badge_key", "nickname", "public", "rank", "streak", "weekly_xp"]);
    expect(Object.keys(r).sort()).toEqual(["entries", "me", "status", "total_ranked", "week_start"]);
  });
});

describe("공개 여부", () => {
  it("비공개 사용자는 목록에 안 나오고 자기 순위만 자기에게 보인다", async () => {
    const r = await globalRanking(U.H);
    expect(rankOf(r, "userH")).toBeNull();
    expect(r.entries.some((e: any) => e.is_me)).toBe(false);
    expect(r.me.public).toBe(false);
    expect(r.me.rank).toBe(1); // 500 XP → 공개한 사람들 사이에서는 1위
    expect(r.me.weekly_xp).toBe(500);
    expect(r.me.nickname).toBe("userH");
  });

  it("비공개 사용자는 다른 사람의 순위 계산에 들어가지 않는다", async () => {
    const hidden = await globalRanking(U.A);
    expect(rankOf(hidden, "userC")).toBe(1);
    expect(hidden.me.rank).toBe(6);
    expect(hidden.total_ranked).toBe(TOTAL);

    // H 가 공개로 바꾸면 500 XP 로 1위가 되고 그 아래가 한 칸씩 내려간다
    expect((await setPublic(U.H, true)).status).toBe("ok");
    const shown = await globalRanking(U.A);
    expect(rankOf(shown, "userH")).toBe(1);
    expect(rankOf(shown, "userC")).toBe(2);
    expect(shown.me.rank).toBe(7);
    expect(shown.total_ranked).toBe(TOTAL + 1);

    // 다시 비공개로 돌리면 원래대로
    expect((await setPublic(U.H, false)).status).toBe("ok");
    expect(await globalRanking(U.A)).toEqual(hidden);
  });

  it("내가 비공개여도 다른 비공개 사용자는 내 순위 계산에서 빠진다", async () => {
    // Z(XP 0) 를 비공개로 → H 의 순위는 그대로여야 한다 (둘 다 비공개)
    const before = (await globalRanking(U.H)).me.rank;
    expect((await setPublic(U.Z, false)).status).toBe("ok");
    expect((await globalRanking(U.H)).me.rank).toBe(before);
    // C 를 비공개로 → 150 XP 가 빠지므로 H(500) 의 순위는 여전히 1 이고, A 의 순위는 한 칸 올라간다
    const aBefore = (await globalRanking(U.A)).me.rank;
    expect((await setPublic(U.C, false)).status).toBe("ok");
    expect((await globalRanking(U.H)).me.rank).toBe(1);
    expect((await globalRanking(U.A)).me.rank).toBe(aBefore - 1);
    expect(rankOf(await globalRanking(U.A), "userC")).toBeNull();
    // 원래대로
    expect((await setPublic(U.Z, true)).status).toBe("ok");
    expect((await setPublic(U.C, true)).status).toBe("ok");
  });

  it("공개 여부 변경은 본인 행만 바꾼다", async () => {
    const others = await rows("select user_id, ranking_public from public.ssong_profiles where user_id <> $1", [U.A]);
    expect((await setPublic(U.A, false)).public).toBe(false);
    expect((await getPublic(U.A)).public).toBe(false);
    expect(await rows("select user_id, ranking_public from public.ssong_profiles where user_id <> $1", [U.A])).toEqual(
      others,
    );
    expect((await setPublic(U.A, true)).public).toBe(true);
    expect((await getPublic(U.A)).public).toBe(true);
  });

  it("비공개는 친구 랭킹에 영향을 주지 않는다", async () => {
    const before = await friendRanking(U.A);
    expect((await setPublic(U.A, false)).status).toBe("ok");
    expect(await friendRanking(U.A)).toEqual(before);
    expect((await setPublic(U.A, true)).status).toBe("ok");
  });

  it("값이 없으면 invalid_value", async () => {
    expect((await setPublic(U.A, null)).status).toBe("invalid_value");
    expect((await getPublic(U.A)).public).toBe(true);
  });
});

describe("동점 규칙", () => {
  it("전체 랭킹의 동점 순서가 친구 랭킹과 같다", async () => {
    const names = ["userT1", "userT2", "userN1", "userN2", "userA", "userB"];
    const friend = await friendRanking(U.A);
    const global = await globalRanking(U.A);
    // 친구 랭킹: XP 많은 순 → 같으면 먼저 도달한 사람 → 닉네임
    expect(orderOf(friend.entries, names)).toEqual(["userT1", "userT2", "userN1", "userN2", "userA", "userB"]);
    // 전체 랭킹도 같은 상대 순서 (같은 공용 함수를 쓴다)
    expect(orderOf(global.entries, names)).toEqual(orderOf(friend.entries, names));
  });

  it("XP 가 같으면 먼저 도달한 사람이 위, 시각까지 같으면 닉네임 순", async () => {
    const r = await globalRanking(U.A);
    expect([rankOf(r, "userT1"), rankOf(r, "userT2")]).toEqual([2, 3]); // 같은 50 XP, T1 이 먼저
    expect([rankOf(r, "userN1"), rankOf(r, "userN2")]).toEqual([4, 5]); // 같은 40 XP·같은 시각, 닉네임 순
  });
});

describe("권한·거절", () => {
  it("로그인하지 않았거나 가입하지 않았으면 거절", async () => {
    const before = await rows("select user_id, ranking_public from public.ssong_profiles order by user_id");
    for (const call of [globalRanking, getPublic]) {
      expect((await call(null)).status).toBe("not_authenticated");
      expect((await call(U.D)).status).toBe("not_registered");
    }
    expect((await setPublic(null, true)).status).toBe("not_authenticated");
    expect((await setPublic(U.D, true)).status).toBe("not_registered");
    // 거절된 요청은 아무 행도 바꾸지 않는다
    expect(await rows("select user_id, ranking_public from public.ssong_profiles order by user_id")).toEqual(before);
  });

  it("anon 은 새 RPC 를 실행할 수 없다", async () => {
    for (const q of [
      "select public.ssong_get_global_ranking()",
      "select public.ssong_get_ranking_public()",
      "select public.ssong_set_ranking_public(true)",
    ]) {
      await expect(as(U.A, q, [], "anon"), q).rejects.toThrow(/permission denied/);
    }
  });

  it("내부 함수는 로그인한 사용자도 실행할 수 없다", async () => {
    for (const q of [
      "select public.ssong_global_ranking_size()",
      `select public.ssong_weekly_rank_rows(array['${U.A}']::uuid[], now())`,
      `select public.ssong_global_ranking('${U.A}', now())`,
      `select public.ssong_weekly_ranking('${U.A}', now())`,
      "select public.ssong_week_start(now())",
    ]) {
      await expect(as(U.A, q), q).rejects.toThrow(/permission denied/);
    }
  });

  it("목록 길이는 교체 단위 함수 한 곳에 있다", async () => {
    expect((await one("select public.ssong_global_ranking_size() n")).n).toBe(50);
  });

  it("프로필 테이블은 직접 쓸 수 없다 (공개 여부도 RPC 로만)", async () => {
    await expect(
      as(U.A, "update public.ssong_profiles set ranking_public = false where user_id = $1", [U.A]),
    ).rejects.toThrow(/permission denied/);
  });
});
