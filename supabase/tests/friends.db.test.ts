// M5-A 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음): 친구 삭제, 인원 상한, 단어 테이블 권한 회수(R-25)
// Supabase 흉내는 gamification.db.test.ts 와 같다. M5-A 직전까지 적용 → "기존 친구 관계"를 만들고 → 나머지 마이그레이션 적용.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIG_DIR = join(__dirname, "..", "migrations");
const FM = "20261212000000_ssong_friends_manage.sql";
const LIMIT = 30;

// A·B: 적용 전부터 친구, C: 남의 관계를 지우려는 사람, D: 가입 안 함
// L: 상한 경계(29명에서 시작), K: 이미 30명(상대가 가득 찬 경우), N: 친구 0명
const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  C: "cccccccc-0000-4000-8000-000000000003",
  D: "dddddddd-0000-4000-8000-000000000004",
  L: "11111111-0000-4000-8000-000000000011",
  K: "22222222-0000-4000-8000-000000000022",
  N: "33333333-0000-4000-8000-000000000033",
} as const;

/** 상한 시험용 들러리 32명 */
const POOL = Array.from({ length: 32 }, (_, i) => `99999999-0000-4000-8000-${String(i).padStart(12, "0")}`);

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
const myCode = (uid: string | null) => rpc(uid, "select public.ssong_get_friend_code() r");
const addFriend = (uid: string | null, code: string) => rpc(uid, "select public.ssong_add_friend($1) r", [code]);
const removeFriend = (uid: string | null, nickname: string | null) =>
  rpc(uid, "select public.ssong_remove_friend($1) r", [nickname]);
const ranking = (uid: string | null) => rpc(uid, "select public.ssong_get_weekly_ranking() r");
const friendRows = (uid: string) =>
  rows("select friend_id from public.ssong_friendships where user_id=$1 order by friend_id", [uid]);
const friendCount = (uid: string) =>
  count("select count(*) c from public.ssong_friendships where user_id=$1", [uid]);
const nicknames = (r: any) => (r.entries as any[]).map((e) => e.nickname).sort();

/** 양방향 친구 행 두 개를 바로 넣는다 (상한 시나리오 준비용, 슈퍼유저) */
async function makeFriends(a: string, b: string) {
  await db.query(
    "insert into public.ssong_friendships (user_id, friend_id) values ($1,$2), ($2,$1) on conflict do nothing",
    [a, b],
  );
}

const codes: Record<string, string> = {};
let abBefore: any[] = [];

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
  for (const f of files.filter((f) => f < FM)) await db.exec(sql(f));

  for (const [k, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id) values ($1)", [id]);
    if (k === "D") continue; // 가입(프로필) 안 한 사용자
    await db.query("insert into public.ssong_profiles (user_id, nickname) values ($1, $2)", [id, `user${k}`]);
    await db.query("insert into public.ssong_user_settings (user_id, lang, purpose, level) values ($1,'en','daily',0)", [
      id,
    ]);
  }
  for (const [i, id] of POOL.entries()) {
    await db.query("insert into auth.users (id) values ($1)", [id]);
    await db.query("insert into public.ssong_profiles (user_id, nickname) values ($1, $2)", [
      id,
      `pool${String(i).padStart(2, "0")}`,
    ]);
  }

  // 적용 전부터 있던 친구 관계: A - B (M5-A 가 기존 행을 건드리지 않는지 확인)
  await makeFriends(U.A, U.B);
  abBefore = await rows("select user_id, friend_id, created_at from public.ssong_friendships order by user_id");

  for (const f of files.filter((f) => f >= FM)) await db.exec(sql(f));

  // 코드는 마이그레이션 뒤에 발급한다 (삭제·추가 시나리오에서 쓴다)
  for (const [k, id] of Object.entries(U)) {
    if (k === "D") continue;
    codes[k] = (await myCode(id)).code;
  }
  for (const [i, id] of POOL.entries()) codes[`P${i}`] = (await myCode(id)).code;
}, 120_000);

describe("상한 값 ssong_friend_limit", () => {
  it("30 명이고, 내부 함수라 authenticated 는 직접 호출할 수 없다", async () => {
    expect(Number((await one("select public.ssong_friend_limit() n")).n)).toBe(LIMIT);
    await expect(as(U.A, "select public.ssong_friend_limit()")).rejects.toThrow(/permission denied/);
  });

  it("랭킹 응답에 friend_limit 이 들어간다", async () => {
    const r = await ranking(U.A);
    expect(r.friend_limit).toBe(LIMIT);
  });
});

describe("기존 친구 관계", () => {
  it("마이그레이션이 적용 전 친구 행을 바꾸지 않았다", async () => {
    expect(await rows("select user_id, friend_id, created_at from public.ssong_friendships order by user_id")).toEqual(
      abBefore,
    );
  });
});

describe("친구 삭제 ssong_remove_friend", () => {
  it("양쪽 행이 함께 사라지고, 두 사람의 랭킹에서 바로 빠진다", async () => {
    const before = await ranking(U.A);
    expect(nicknames(before)).toEqual(["userA", "userB"]);
    expect(before.friend_count).toBe(1);

    const r = await removeFriend(U.A, "userB");
    expect(r).toEqual({ status: "ok", nickname: "userB" });
    expect(await friendRows(U.A)).toEqual([]);
    expect(await friendRows(U.B)).toEqual([]);

    const after = await ranking(U.A);
    expect(nicknames(after)).toEqual(["userA"]);
    expect(after.friend_count).toBe(0);
    expect(nicknames(await ranking(U.B))).toEqual(["userB"]);
  });

  it("삭제한 친구를 같은 코드로 다시 추가할 수 있다", async () => {
    expect(await addFriend(U.A, codes.B!)).toEqual({ status: "ok", nickname: "userB" });
    expect((await friendRows(U.A)).map((x) => x.friend_id)).toEqual([U.B]);
    expect((await friendRows(U.B)).map((x) => x.friend_id)).toEqual([U.A]);
    expect(nicknames(await ranking(U.B))).toEqual(["userA", "userB"]);
  });

  it("닉네임 대소문자·앞뒤 공백은 무시한다", async () => {
    expect((await removeFriend(U.B, "  USERa ")).status).toBe("ok");
    expect(await friendCount(U.A)).toBe(0);
    expect(await addFriend(U.A, codes.B!)).toEqual({ status: "ok", nickname: "userB" });
  });

  it("남의 관계·내 친구가 아닌 사람·나 자신·없는 닉네임은 모두 not_found, 행은 그대로", async () => {
    for (const nickname of ["userA", "userB", "userC", "없는닉", "", "   "]) {
      // C 는 친구가 없다 → A·B 의 관계도 지울 수 없다
      expect((await removeFriend(U.C, nickname)).status, nickname).toBe("not_found");
    }
    expect((await removeFriend(U.A, "userA")).status).toBe("not_found"); // 나 자신
    expect((await removeFriend(U.A, "userC")).status).toBe("not_found"); // 친구가 아닌 사람
    expect((await removeFriend(U.A, null)).status).toBe("not_found");
    expect(await friendCount(U.A)).toBe(1);
    expect(await friendCount(U.B)).toBe(1);
  });

  it("비로그인·미가입", async () => {
    expect((await removeFriend(null, "userB")).status).toBe("not_authenticated");
    expect((await removeFriend(U.D, "userB")).status).toBe("not_registered");
  });

  it("authenticated 는 친구 행을 직접 지울 수 없다 (RPC 로만)", async () => {
    await expect(as(U.A, "delete from public.ssong_friendships where user_id = $1", [U.A])).rejects.toThrow(
      /permission denied/,
    );
    expect(await friendCount(U.A)).toBe(1);
  });
});

describe("인원 상한", () => {
  it("29명이면 30번째를 추가할 수 있다", async () => {
    for (let i = 0; i < 29; i += 1) await makeFriends(U.L, POOL[i]!);
    expect(await friendCount(U.L)).toBe(29);
    expect(await addFriend(U.L, codes.P29!)).toEqual({ status: "ok", nickname: "pool29" });
    expect(await friendCount(U.L)).toBe(LIMIT);
  });

  it("30명이면 거절하고(whose: me) 친구 행은 늘지 않는다", async () => {
    const r = await addFriend(U.L, codes.P30!);
    expect(r).toEqual({ status: "friend_limit", limit: LIMIT, whose: "me" });
    expect(await friendCount(U.L)).toBe(LIMIT);
    expect(await friendCount(POOL[30]!)).toBe(0);
  });

  it("거절은 실패 횟수에 들어가지 않는다 (올바른 코드이므로)", async () => {
    expect(await count("select count(*) c from public.ssong_friend_code_failures where user_id=$1", [U.L])).toBe(0);
    // 10번 더 시도해도 too_many_attempts 로 바뀌지 않는다
    for (let i = 0; i < 10; i += 1) expect((await addFriend(U.L, codes.P30!)).status).toBe("friend_limit");
  });

  it("상대가 30명이면 내 친구가 0명이어도 거절한다 (whose: friend)", async () => {
    for (let i = 0; i < LIMIT; i += 1) await makeFriends(U.K, POOL[i]!);
    expect(await friendCount(U.K)).toBe(LIMIT);
    expect(await friendCount(U.N)).toBe(0);
    expect(await addFriend(U.N, codes.K!)).toEqual({ status: "friend_limit", limit: LIMIT, whose: "friend" });
    expect(await friendCount(U.N)).toBe(0);
  });

  it("한 명을 삭제하면 다시 추가할 수 있다", async () => {
    expect((await removeFriend(U.L, "pool00")).status).toBe("ok");
    expect(await friendCount(U.L)).toBe(LIMIT - 1);
    expect(await addFriend(U.L, codes.P30!)).toEqual({ status: "ok", nickname: "pool30" });
    expect(await friendCount(U.L)).toBe(LIMIT);
    expect(await friendCount(POOL[0]!)).toBe(1); // pool00 은 K 와만 친구로 남는다
  });

  it("상한 검사는 self·already_friends 보다 뒤 (코드 검사 순서 유지)", async () => {
    expect((await addFriend(U.L, codes.L!)).status).toBe("self");
    expect((await addFriend(U.L, codes.P29!)).status).toBe("already_friends");
    expect((await addFriend(U.L, "ZZZZZZZZ")).status).toBe("invalid_code");
  });
});

describe("R-25: 단어·트랙 테이블 직접 조회 차단", () => {
  it("authenticated·anon 은 ssong_words·ssong_word_tracks 를 읽을 수 없다", async () => {
    for (const role of ["authenticated", "anon"]) {
      for (const q of [
        "select * from public.ssong_words",
        "select word, meaning_ko, example from public.ssong_words limit 1",
        "select count(*) from public.ssong_words",
        "select * from public.ssong_word_tracks",
      ]) {
        await expect(as(U.A, q, [], role), `${role}: ${q}`).rejects.toThrow(/permission denied/);
      }
    }
  });

  it("권한이 다시 생겨도 정책이 없어 한 행도 보이지 않는다 (RLS 두 겹)", async () => {
    const policies = await count(
      "select count(*) c from pg_policies where schemaname='public' and tablename in ('ssong_words','ssong_word_tracks')",
    );
    expect(policies).toBe(0);
    const rls = await rows(
      "select relname, relrowsecurity from pg_class where relname in ('ssong_words','ssong_word_tracks') order by relname",
    );
    expect(rls).toEqual([
      { relname: "ssong_word_tracks", relrowsecurity: true },
      { relname: "ssong_words", relrowsecurity: true },
    ]);
    // 권한만 돌려줘도(정책 없음) 결과는 0행
    await db.exec("grant select on table public.ssong_words to authenticated");
    try {
      expect(await as(U.A, "select * from public.ssong_words")).toEqual([]);
    } finally {
      await db.exec("revoke all on table public.ssong_words from authenticated");
    }
  });

  it("문장 테이블도 같은 규칙이다 (M4 부터)", async () => {
    for (const q of ["select * from public.ssong_sentences", "select * from public.ssong_sentence_tracks"]) {
      await expect(as(U.A, q), q).rejects.toThrow(/permission denied/);
    }
  });

  it("학습·복습·말하기는 RPC 로 그대로 동작한다", async () => {
    const start = await rpc(U.A, "select public.ssong_start_session(5) r");
    expect(start.status).toBe("ok");
    expect(start.words).toHaveLength(5);
    expect(start.words[0]).toHaveProperty("word");
    expect(start.words[0]).toHaveProperty("meaning");

    const quiz = (await one("select quiz from public.ssong_study_sessions where id=$1", [start.session_id]))
      .quiz as any[];
    expect(quiz).toHaveLength(5);
    // 3개 정답 + 2개 오답 → 오답은 box 0, 바로 복습 대상
    const submitted = await rpc(U.A, "select public.ssong_submit_answers($1, $2::jsonb) r", [
      start.session_id,
      JSON.stringify(
        quiz.map((q, i) => ({
          word_id: q.word_id,
          choice: i < 2 ? (q.answer + 1) % q.choices.length : q.answer,
        })),
      ),
    ]);
    expect([submitted.status, submitted.correct, submitted.total]).toEqual(["ok", 3, 5]);
    expect(submitted.results[0]).toHaveProperty("word");

    // 복습 세트는 카드(words) 없이 문제(questions)만 내려온다
    const review = await rpc(U.A, "select public.ssong_start_review(5) r");
    expect(review.status).toBe("ok");
    expect(review.words).toEqual([]);
    expect(review.questions).toHaveLength(2);
    expect(review.questions[0]).toHaveProperty("choices");

    const speaking = await rpc(U.A, "select public.ssong_start_speaking() r");
    expect(speaking.status).toBe("ok");
    expect(speaking.sentences.length).toBeGreaterThan(0);

    const dashboard = await rpc(U.A, "select public.ssong_get_dashboard() r");
    expect(dashboard.status).toBe("ok");
    expect(dashboard.today_words).toBe(5);
  });

  it("단어를 읽는 내부 함수는 authenticated 가 호출할 수 없다", async () => {
    for (const q of [
      "select public.ssong_session_payload(gen_random_uuid(), false)",
      "select public.ssong_session_result(gen_random_uuid(), 'ok')",
      "select public.ssong_build_question(gen_random_uuid(), 'meaning_choice')",
      `select public.ssong_build_typed_quiz('${U.A}', '{}'::uuid[], 'new')`,
    ]) {
      await expect(as(U.A, q), q).rejects.toThrow(/permission denied/);
    }
  });

  // 20261221000000: 호출처가 없던 ssong_build_quiz 삭제 (D-067)
  it("ssong_build_quiz 는 삭제되어 남아 있지 않고, 대체 함수와 학습 흐름은 그대로다", async () => {
    expect(
      await count("select count(*) c from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='ssong_build_quiz'"),
    ).toBe(0);
    // 같은 이름의 다른 시그니처도 남지 않았다
    expect(await rows("select to_regprocedure('public.ssong_build_quiz(uuid[])') r")).toEqual([{ r: null }]);
    // 대체 함수는 그대로 있고(내부 전용), 세션 시작·제출이 계속 동작한다
    expect(await count("select count(*) c from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='ssong_build_typed_quiz'")).toBe(1);
    const started = await rpc(U.N, "select public.ssong_start_session(5) r");
    expect(started.status).toBe("ok");
    expect(started.questions).toHaveLength(5);
    for (const q of started.questions) expect(typeof q.type).toBe("string");
  });
});

// 기대 개수는 저장소의 콘텐츠 JSON 에서 계산한다 (콘텐츠를 더해도 숫자를 고치지 않게)
const CONTENT_DIR = join(__dirname, "..", "..", "content");
function contentItems(kind: "words" | "sentences") {
  const dir = join(CONTENT_DIR, kind, "en");
  return readdirSync(dir)
    .filter((n) => n.endsWith(".json"))
    .flatMap((n) => {
      const file = JSON.parse(readFileSync(join(dir, n), "utf8"));
      return (file[kind] as { tracks: string[] }[]).map((item) => ({ level: file.level as number, ...item }));
    });
}

describe("콘텐츠 시드", () => {
  it("단어·문장 개수와 Lv5 여행 트랙 개수가 콘텐츠 파일과 같다", async () => {
    const words = contentItems("words");
    const sentences = contentItems("sentences");
    const lv5Travel = (items: { level: number; tracks: string[] }[]) =>
      items.filter((i) => i.level === 5 && i.tracks.includes("travel")).length;
    expect(await count("select count(*) c from public.ssong_words where lang='en'")).toBe(words.length);
    expect(await count("select count(*) c from public.ssong_sentences where lang='en'")).toBe(sentences.length);
    expect(
      await count(
        "select count(*) c from public.ssong_words w join public.ssong_word_tracks t on t.word_id=w.id where w.lang='en' and w.level=5 and t.track='travel'",
      ),
    ).toBe(lv5Travel(words));
    expect(
      await count(
        "select count(*) c from public.ssong_sentences s join public.ssong_sentence_tracks t on t.sentence_id=s.id where s.lang='en' and s.level=5 and t.track='travel'",
      ),
    ).toBe(lv5Travel(sentences));
  });

  it("새 단어는 content_key 로 들어가고 예문에 단어가 그대로 있다", async () => {
    const added = await rows(
      "select content_key, word, meaning_ko, example from public.ssong_words where content_key in ('en-5-layover','en-5-wanderlust','en-5-amenity') order by content_key",
    );
    expect(added).toHaveLength(3);
    for (const w of added) expect(w.example.toLowerCase()).toContain(w.word);
  });
});
