// M9-A 문장 퀴즈 2종 + 문장 복습(SRS) 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음)
// Supabase 흉내는 sentenceBuild.db.test.ts 와 같다. 문장 퀴즈(SQ) 직전까지 적용 → 기존 단어·문장 만들기 XP 기록을 만들고 → SQ 적용.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIG_DIR = join(__dirname, "..", "migrations");
const SQ = "20261222000000_ssong_sentence_quiz.sql";

// 기대값은 콘텐츠 파일에서 계산한다 (콘텐츠를 더해도 숫자를 손으로 고치지 않게)
const CONTENT_DIR = join(__dirname, "..", "..", "content", "sentences", "en");
const CONTENT = readdirSync(CONTENT_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(CONTENT_DIR, f), "utf8")) as { level: number; sentences: { tracks: string[] }[] });
const trackCount = (level: number, track: string) =>
  CONTENT.find((c) => c.level === level)!.sentences.filter((s) => s.tracks.includes(track)).length;
const levelCount = (level: number) => CONTENT.find((c) => c.level === level)!.sentences.length;
const TOTAL_SENTENCES = CONTENT.reduce((n, c) => n + c.sentences.length, 0);

// A: 기본 흐름(daily Lv0), B: 다른 사용자, F: 트랙 문장 0개(business Lv1), T: 트랙 문장이 세트보다 많음(exam Lv2),
// G: 트랙 문장 일부(business Lv1 + 테스트 문장 몇 개를 그 트랙에 넣어 만든다),
// P: 미시도 우선(daily Lv1), V: vocab, C/D/E: 상한 경계, Y: 어제 XP, I: 다른 종류 XP 와 독립,
// R: 문장 복습, K: 출석·대시보드, X: 이어하기·만료, J: 콘텐츠 없음(ja), N: 설정 없음, W: 기존 기록
const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  F: "23232323-0000-4000-8000-000000000003",
  T: "12121212-0000-4000-8000-000000000004",
  P: "13131313-0000-4000-8000-000000000005",
  V: "14141414-0000-4000-8000-000000000006",
  C: "cccccccc-0000-4000-8000-000000000007",
  D: "dddddddd-0000-4000-8000-000000000008",
  E: "eeeeeeee-0000-4000-8000-000000000009",
  Y: "15151515-0000-4000-8000-000000000010",
  I: "16161616-0000-4000-8000-000000000011",
  R: "17171717-0000-4000-8000-000000000012",
  K: "18181818-0000-4000-8000-000000000013",
  X: "19191919-0000-4000-8000-000000000014",
  J: "20202020-0000-4000-8000-000000000015",
  N: "21212121-0000-4000-8000-000000000016",
  W: "22222222-0000-4000-8000-000000000017",
  G: "24242424-0000-4000-8000-000000000018",
} as const;

const SETTINGS: Partial<Record<keyof typeof U, [string, string, number]>> = {
  A: ["en", "daily", 0],
  B: ["en", "daily", 0],
  F: ["en", "business", 1],
  T: ["en", "exam", 2],
  P: ["en", "daily", 1],
  V: ["en", "vocab", 3],
  C: ["en", "daily", 2],
  D: ["en", "daily", 2],
  E: ["en", "daily", 2],
  Y: ["en", "daily", 2],
  I: ["en", "daily", 3],
  R: ["en", "daily", 4],
  K: ["en", "daily", 5],
  X: ["en", "daily", 4],
  J: ["ja", "daily", 0],
  W: ["en", "daily", 0],
  G: ["en", "business", 1],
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
const start = (uid: string | null) => rpc(uid, "select public.ssong_start_sentence_quiz() r");
const startReview = (uid: string | null) => rpc(uid, "select public.ssong_start_sentence_review() r");
const answer = (uid: string | null, sid: string | null, ord: number | null, choice: number | null) =>
  rpc(uid, "select public.ssong_answer_sentence_quiz($1, $2, $3) r", [sid, ord, choice]);
const finish = (uid: string | null, sid: string | null) => rpc(uid, "select public.ssong_finish_sentence_quiz($1) r", [sid]);
const dashboard = (uid: string) => rpc(uid, "select public.ssong_get_dashboard() r");
const squizXpRows = (uid: string) =>
  rows(
    "select kind, xp from public.ssong_xp_events where user_id=$1 and kind in ('squiz','squiz_bonus') order by created_at, kind",
    [uid],
  );

/** 세션에 저장된 문항(정답 포함, 슈퍼유저로 읽음) */
type StoredItem = {
  sentence_id: string;
  type: "meaning" | "blank";
  sentence: string;
  translation: string;
  choices: string[];
  answer: number;
  blank_sentence?: string;
  word?: string;
};
const storedItems = async (sid: string) =>
  (await one("select items from public.ssong_squiz_sessions where id=$1", [sid])).items as StoredItem[];
const wrongChoice = (item: StoredItem) => (item.answer === 0 ? 1 : 0);

/** 세트 전체에 답한다. plan[i]: true = 정답, false = 오답, null = 답하지 않음 (기본 정답) */
async function answerAll(uid: string, sid: string, plan: (boolean | null)[] = []) {
  const items = await storedItems(sid);
  const out: any[] = [];
  for (const [i, item] of items.entries()) {
    const p = plan[i] === undefined ? true : plan[i];
    if (p === null) continue;
    out.push(await answer(uid, sid, i + 1, p ? item.answer : wrongChoice(item)));
  }
  return out;
}

async function playSet(uid: string, plan: (boolean | null)[] = []) {
  const s = await start(uid);
  expect(s.status).toBe("ok");
  await answerAll(uid, s.session_id, plan);
  return { start: s, result: await finish(uid, s.session_id) };
}

/** 오늘 이미 받은 문장 퀴즈 XP 를 직접 넣는다 (마감된 빈 세션 + XP 기록, 슈퍼유저) */
async function addSquizXp(uid: string, at: string, xp: number) {
  const sid = (
    await one(
      "insert into public.ssong_squiz_sessions (user_id, kind, lang, level, purpose, track, items, status, completed, created_at, submitted_at) values ($1,'quiz','en',0,'daily','daily','[]','submitted',true,$2::timestamptz,$2::timestamptz) returning id",
      [uid, at],
    )
  ).id;
  await db.query(
    "insert into public.ssong_xp_events (user_id, squiz_session_id, kind, xp, created_at) values ($1,$2,'squiz',$3,$4::timestamptz)",
    [uid, sid, xp, at],
  );
}

const sentenceTracks = async (ids: string[]) =>
  rows("select sentence_id, array_agg(track order by track) tracks from public.ssong_sentence_tracks where sentence_id = any($1::uuid[]) group by sentence_id", [
    ids,
  ]);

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
  for (const f of files.filter((f) => f < SQ)) await db.exec(sql(f));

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

  // W: 문장 퀴즈 이전의 단어 세트 + 문장 만들기 세트 → 마이그레이션 뒤에도 XP 기록이 그대로인지 확인
  const w = await rpc(U.W, "select public.ssong_start_session(10) r");
  const quiz = (await one("select quiz from public.ssong_study_sessions where id=$1", [w.session_id])).quiz as any[];
  await rpc(U.W, "select public.ssong_submit_answers($1, $2::jsonb) r", [
    w.session_id,
    JSON.stringify(quiz.map((q) => ({ word_id: q.word_id, choice: q.answer }))),
  ]);
  const b = await rpc(U.W, "select public.ssong_start_build() r");
  await rpc(U.W, "select public.ssong_finish_build($1) r", [b.session_id]);
  xpBefore = await rows(
    "select id, user_id, session_id, speaking_session_id, build_session_id, kind, xp, created_at from public.ssong_xp_events order by id",
  );

  await db.exec(sql(SQ));
  for (const f of files.filter((f) => f > SQ)) await db.exec(sql(f));
}, 120_000);

describe("규칙 값·빈칸 문항", () => {
  it("규칙 값: 정답 10, 보너스 20, 하루 300, 세트 10", async () => {
    expect(await one("select * from public.ssong_squiz_rules()")).toEqual({
      correct_xp: 10,
      bonus_xp: 20,
      daily_cap: 300,
      set_size: 10,
    });
  });

  it("시드의 모든 문장: 빈칸 단어는 문장에 철자 그대로 한 번 나오는 학습 단어, 보기 4개 서로 다름, 오답은 같은 레벨·다른 뜻·문장에 없는 단어", async () => {
    const all = await rows(
      "select s.id, s.sentence, s.level, public.ssong_squiz_blank(s.id) b from public.ssong_sentences s where s.lang='en'",
    );
    expect(all).toHaveLength(TOTAL_SENTENCES);
    let made = 0;
    for (const s of all) {
      if (s.b === null) continue;
      made += 1;
      const b = s.b as { blank_sentence: string; word: string; choices: string[]; answer: number };
      expect(Object.keys(b).sort()).toEqual(["answer", "blank_sentence", "choices", "word"]);
      expect(b.choices).toHaveLength(4);
      expect(new Set(b.choices.map((c) => c.toLowerCase())).size).toBe(4);
      expect(b.choices[b.answer]).toBe(b.word);
      expect(b.blank_sentence.split("____")).toHaveLength(2);
      // 빈칸에 정답 단어를 넣으면 원문(대소문자 무시)
      const [pre, post] = b.blank_sentence.split("____");
      const restored = `${pre}${b.word}${post}`;
      expect(restored.toLowerCase()).toBe(s.sentence.toLowerCase());
      const tokens = new Set(
        s.sentence.split(/\s+/).map((t: string) => t.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "").toLowerCase()),
      );
      for (const [i, c] of b.choices.entries()) {
        expect(c).toMatch(/^[a-z]{3,}$/);
        if (i === b.answer) continue;
        expect(tokens.has(c)).toBe(false);
        expect(c.startsWith(b.word) || b.word.startsWith(c)).toBe(false);
        // 정답 단어와 같은 레벨에 있고 뜻이 다른 학습 단어
        const same = await count(
          "select count(*) c from public.ssong_words a join public.ssong_words d on d.lang = a.lang and d.level = a.level where a.lang='en' and lower(a.word)=$1 and lower(d.word)=$2 and d.meaning_ko <> a.meaning_ko",
          [b.word, c],
        );
        expect(same, c).toBeGreaterThan(0);
      }
    }
    // 빈칸을 만들 수 없는 문장은 뜻 고르기로만 나온다. 대부분은 만들 수 있어야 한다(콘텐츠 기준 95% 이상)
    expect(made / TOTAL_SENTENCES).toBeGreaterThan(0.95);
  }, 120_000);

  it("활용형은 추정하지 않는다: 학습 단어가 철자 그대로 없으면 null", async () => {
    const sid = (
      await one(
        "insert into public.ssong_sentences (content_key, lang, level, sentence, translation) values ('test-noblank','en',0,'Zzzq xxyq!','테스트') returning id",
      )
    ).id;
    expect((await one("select public.ssong_squiz_blank($1) b", [sid])).b).toBeNull();
    await db.query("delete from public.ssong_sentences where id=$1", [sid]);
  });
});

describe("시작 ssong_start_sentence_quiz", () => {
  it("10문항, 뜻 고르기 5 : 빈칸 5, 응답에 정답이 없다 (키 집합)", async () => {
    const s = await start(U.A);
    expect(s.status).toBe("ok");
    expect(s.kind).toBe("quiz");
    expect(s.resumed).toBe(false);
    expect(s.items).toHaveLength(10);
    expect(s.daily_cap).toBe(300);
    expect(s.today_squiz_xp).toBe(0);
    expect(JSON.stringify(s)).not.toMatch(/user_id|"answer"/);
    const types = s.items.map((i: any) => i.type);
    expect(types.filter((t: string) => t === "blank")).toHaveLength(5);
    expect(types.filter((t: string) => t === "meaning")).toHaveLength(5);
    const stored = await storedItems(s.session_id);
    for (const [i, item] of s.items.entries()) {
      const st = stored[i]!;
      expect(item.ord).toBe(i + 1);
      expect(item.answered).toBe(false);
      expect(item.choices).toEqual(st.choices);
      expect(new Set(item.choices).size).toBe(item.choices.length);
      if (item.type === "meaning") {
        expect(Object.keys(item).sort()).toEqual(["answered", "choices", "ord", "sentence", "type"]);
        expect(item.choices).toHaveLength(4);
        expect(item.choices).toContain(st.translation);
        expect(item.choices[st.answer]).toBe(st.translation);
        // 오답 뜻은 같은 레벨의 다른 문장 번역
        for (const c of item.choices) {
          expect(await count("select count(*) c from public.ssong_sentences where lang='en' and level=0 and translation=$1", [c])).toBeGreaterThan(0);
        }
      } else {
        expect(Object.keys(item).sort()).toEqual(["answered", "blank_sentence", "choices", "ord", "translation", "type"]);
        expect(item.blank_sentence).toContain("____");
        expect(JSON.stringify(item)).not.toContain(st.sentence);
      }
    }
    // 서로 다른 문장 10개, 모두 daily Lv0
    const ids = stored.map((i) => i.sentence_id);
    expect(new Set(ids).size).toBe(10);
    const tracks = await sentenceTracks(ids);
    expect(tracks.every((t) => t.tracks.includes("daily"))).toBe(true);
    expect(await count("select count(*) c from public.ssong_sentences where id = any($1::uuid[]) and level=0", [ids])).toBe(10);
  });

  it("트랙 문장이 없으면 같은 레벨 daily 로 채운다 (business Lv1)", async () => {
    expect(trackCount(1, "business")).toBe(0);
    const s = await start(U.F);
    expect([s.status, s.filled_from_daily, s.items.length]).toEqual(["ok", true, 10]);
    const ids = (await storedItems(s.session_id)).map((i) => i.sentence_id);
    expect((await sentenceTracks(ids)).every((t) => t.tracks.includes("daily"))).toBe(true);
  });

  it("트랙 문장이 세트보다 많으면 트랙 안에서만 낸다 (exam Lv2)", async () => {
    const exam = trackCount(2, "exam");
    expect(exam).toBeGreaterThanOrEqual(10);
    const s = await start(U.T);
    expect([s.status, s.filled_from_daily, s.items.length]).toEqual(["ok", false, 10]);
    const ids = (await storedItems(s.session_id)).map((i) => i.sentence_id);
    const tracks = await sentenceTracks(ids);
    expect(tracks.filter((t) => t.tracks.includes("exam"))).toHaveLength(10);
    expect(await count("select count(*) c from public.ssong_sentences where id = any($1::uuid[]) and level=2", [ids])).toBe(10);
  });

  // 레벨당 문장 100개부터는 어떤 레벨·트랙도 10개를 넘으므로(business Lv1 처럼 0개인 조합만 예외),
  // "트랙에 세트보다 적게 있다" 는 상황은 테스트 문장을 그 트랙에 넣어 만든다.
  it("트랙 문장이 세트보다 적으면 트랙 전부 + daily 로 채운다 (테스트 문장으로 만든 business Lv1)", async () => {
    expect(trackCount(1, "business")).toBe(0);
    const partial = 4;
    const made: string[] = [];
    for (let i = 0; i < partial; i += 1) {
      const id = (
        await one(
          "insert into public.ssong_sentences (content_key, lang, level, sentence, translation) values ($1,'en',1,$2,$3) returning id",
          [`test-partial-${i}`, `Our office opens at nine every day number ${"a".repeat(i + 1)}.`, `우리 사무실은 매일 아홉 시에 열어요 ${"가".repeat(i + 1)}.`],
        )
      ).id as string;
      await db.query("insert into public.ssong_sentence_tracks (sentence_id, track) values ($1,'daily'), ($1,'business')", [id]);
      made.push(id);
    }
    try {
      const s = await start(U.G);
      expect([s.status, s.filled_from_daily, s.items.length]).toEqual(["ok", true, 10]);
      const ids = (await storedItems(s.session_id)).map((i) => i.sentence_id);
      const tracks = await sentenceTracks(ids);
      // 트랙 문장 4개가 모두 들어가고, 나머지 6개는 같은 레벨 daily 로 채운다
      expect(tracks.filter((t) => t.tracks.includes("business"))).toHaveLength(partial);
      expect(new Set(ids.slice(0, partial))).toEqual(new Set(made));
      expect(tracks.every((t) => t.tracks.includes("business") || t.tracks.includes("daily"))).toBe(true);
      expect(await count("select count(*) c from public.ssong_sentences where id = any($1::uuid[]) and level=1", [ids])).toBe(10);
    } finally {
      // 뒤에 오는 "콘텐츠 수는 그대로" 검사를 위해 지운다 (트랙·세트 행은 on delete cascade 로 함께 지워진다)
      await db.query("delete from public.ssong_sentences where id = any($1::uuid[])", [made]);
    }
  });

  it("vocab 은 트랙 필터 없이 레벨 전체, 채우지 않음", async () => {
    const s = await start(U.V);
    expect([s.status, s.filled_from_daily, s.track, s.items.length]).toEqual(["ok", false, null, 10]);
  });

  it("아직 답하지 않은 문장을 먼저 (daily Lv1 → 세트끼리 겹치지 않음)", async () => {
    const sets = Math.floor(trackCount(1, "daily") / 10);
    expect(sets).toBeGreaterThanOrEqual(3);
    const seen = new Set<string>();
    for (let i = 0; i < 3; i += 1) {
      const { start: s } = await playSet(U.P);
      for (const item of await storedItems(s.session_id)) {
        expect(seen.has(item.sentence_id)).toBe(false);
        seen.add(item.sentence_id);
      }
    }
    expect(seen.size).toBe(30);
  });

  it("이어하기: 12시간 안의 미마감 세트, 답한 문항만 결과(정답 포함)를 담는다", async () => {
    const s = await start(U.X);
    const items = await storedItems(s.session_id);
    await answer(U.X, s.session_id, 1, items[0]!.answer);
    await answer(U.X, s.session_id, 2, wrongChoice(items[1]!));
    const again = await start(U.X);
    expect([again.resumed, again.session_id]).toEqual([true, s.session_id]);
    expect(again.items[0]).toMatchObject({ answered: true, correct: true, choice: items[0]!.answer, answer: items[0]!.answer });
    expect(again.items[0].sentence).toBe(items[0]!.sentence);
    expect(again.items[0].translation).toBe(items[0]!.translation);
    expect(again.items[1]).toMatchObject({ answered: true, correct: false, answer: items[1]!.answer });
    for (const item of again.items.slice(2)) expect(item).not.toHaveProperty("answer");
    // 복습 세션과는 따로 이어 한다
    expect((await startReview(U.X)).status).toBe("ok");
    expect((await start(U.X)).session_id).toBe(s.session_id);
  });

  it("설정을 바꾸면 이어하지 않는다, 12시간이 지난 세트는 이어하지 않고 답변도 expired", async () => {
    const r = await start(U.X);
    expect(r.resumed).toBe(true);
    await db.query("update public.ssong_user_settings set updated_at = now() where user_id=$1", [U.X]);
    const fresh = await start(U.X);
    expect(fresh.resumed).toBe(false);
    await db.query("update public.ssong_squiz_sessions set created_at = now() - interval '13 hours' where id = any($1::uuid[])", [
      [r.session_id, fresh.session_id],
    ]);
    await db.query("update public.ssong_user_settings set updated_at = now() - interval '1 day' where user_id=$1", [U.X]);
    expect(await answer(U.X, fresh.session_id, 1, 0)).toEqual({ status: "expired" });
    expect(await count("select count(*) c from public.ssong_squiz_results where session_id=$1", [fresh.session_id])).toBe(0);
    const third = await start(U.X);
    expect(third.resumed).toBe(false);
    expect(third.session_id).not.toBe(fresh.session_id);
  });

  it("콘텐츠 없음·설정 없음·비로그인", async () => {
    expect(await start(U.J)).toEqual({ status: "no_content", lang: "ja", level: 0, purpose: "daily" });
    expect(await start(U.N)).toEqual({ status: "no_settings" });
    expect(await start(null)).toEqual({ status: "not_authenticated" });
    expect(await startReview(U.N)).toEqual({ status: "no_settings" });
    expect(await startReview(null)).toEqual({ status: "not_authenticated" });
  });
});

describe("답변 ssong_answer_sentence_quiz", () => {
  let sid = "";
  let items: StoredItem[] = [];
  beforeAll(async () => {
    const s = await start(U.B);
    sid = s.session_id;
    items = await storedItems(sid);
  });

  it("정답/오답 판정, 답한 뒤에만 정답 번호·원문·번역을 준다", async () => {
    const ok = await answer(U.B, sid, 1, items[0]!.answer);
    expect(ok).toEqual({
      status: "ok",
      session_id: sid,
      ord: 1,
      type: items[0]!.type,
      choice: items[0]!.answer,
      answer: items[0]!.answer,
      correct: true,
      sentence: items[0]!.sentence,
      translation: items[0]!.translation,
    });
    const ng = await answer(U.B, sid, 2, wrongChoice(items[1]!));
    expect([ng.status, ng.correct, ng.answer, ng.choice]).toEqual(["ok", false, items[1]!.answer, wrongChoice(items[1]!)]);
  });

  it("문항당 한 번만: 다른 보기로 다시 답해도 첫 결과 그대로", async () => {
    const again = await answer(U.B, sid, 2, items[1]!.answer);
    expect([again.status, again.correct, again.choice]).toEqual(["already_answered", false, wrongChoice(items[1]!)]);
    expect(await count("select count(*) c from public.ssong_squiz_results where session_id=$1 and ord=2", [sid])).toBe(1);
  });

  it("범위 밖 보기·문항 번호는 invalid_choice 이고 아무것도 저장하지 않는다", async () => {
    for (const [ord, choice] of [
      [3, -1],
      [3, items[2]!.choices.length],
      [3, null],
      [0, 0],
      [11, 0],
      [null, 0],
    ] as const) {
      expect(await answer(U.B, sid, ord, choice)).toEqual({ status: "invalid_choice" });
    }
    expect(await count("select count(*) c from public.ssong_squiz_results where session_id=$1", [sid])).toBe(2);
  });

  it("다른 사람의 세션은 답·마감할 수 없다 (not_found)", async () => {
    expect(await answer(U.A, sid, 3, 0)).toEqual({ status: "not_found" });
    expect(await finish(U.A, sid)).toEqual({ status: "not_found" });
    expect(await answer(null, sid, 3, 0)).toEqual({ status: "not_authenticated" });
    expect(await answer(U.B, null, 3, 0)).toEqual({ status: "not_found" });
  });

  it("마감 뒤 남은 문항은 finished, 답한 문항은 already_answered", async () => {
    await finish(U.B, sid);
    expect(await answer(U.B, sid, 3, 0)).toEqual({ status: "finished" });
    expect((await answer(U.B, sid, 1, 0)).status).toBe("already_answered");
  });
});

describe("문장 복습 기록 (SRS)", () => {
  it("처음 답한 문장: 맞히면 상자 1·내일 0시(KST), 틀리면 상자 0·바로. 단어 복습 기록과 분리", async () => {
    const wordsBefore = await count("select count(*) c from public.ssong_user_words where user_id=$1", [U.B]);
    const r = await rows(
      `select us.box, us.correct_count, us.wrong_count,
              us.due_at = (((us.last_answered_at at time zone 'Asia/Seoul')::date + 1)::timestamp at time zone 'Asia/Seoul') as due_tomorrow,
              us.due_at = us.last_answered_at as due_now, q.ord
         from public.ssong_user_sentences us
         join public.ssong_squiz_results q on q.user_id = us.user_id and q.sentence_id = us.sentence_id
        where us.user_id=$1 and q.answered order by q.ord`,
      [U.B],
    );
    expect(r).toEqual([
      { box: 1, correct_count: 1, wrong_count: 0, due_tomorrow: true, due_now: false, ord: 1 },
      { box: 0, correct_count: 0, wrong_count: 1, due_tomorrow: false, due_now: true, ord: 2 },
    ]);
    // 답하지 않고 마감된 문항은 복습 기록을 만들지 않는다
    expect(await count("select count(*) c from public.ssong_user_sentences where user_id=$1", [U.B])).toBe(2);
    expect(await count("select count(*) c from public.ssong_user_words where user_id=$1", [U.B])).toBe(wordsBefore);
  });

  it("상자 이동은 ssong_srs_next (맞히면 +1 최대 5, 틀리면 0)", async () => {
    const r = await rows(
      "select b, c, (select box from public.ssong_srs_next(b, c, now())) nb from (values (0,true),(4,true),(5,true),(3,false),(5,false)) v(b,c)",
    );
    expect(r.map((x) => x.nb)).toEqual([1, 5, 5, 0, 0]);
  });

  it("복습 대상: 틀린 문장만(맞힌 문장은 내일), 상자 낮은 순, 같은 두 유형, 답하면 상자가 움직인다", async () => {
    const plan = [true, false, true, false, true, false, true, false, true, false];
    const { start: s } = await playSet(U.R, plan);
    const stored = await storedItems(s.session_id);
    const wrongIds = stored.filter((_, i) => !plan[i]).map((i) => i.sentence_id).sort();

    const d = await dashboard(U.R);
    expect([d.review_due, d.review_due_sentences]).toEqual([0, 5]);

    const rv = await startReview(U.R);
    expect([rv.status, rv.kind, rv.resumed, rv.items.length]).toEqual(["ok", "review", false, 5]);
    const rvItems = await storedItems(rv.session_id);
    expect(rvItems.map((i) => i.sentence_id).sort()).toEqual(wrongIds);
    // 5문항: 빈칸 floor(5/2) = 2 (빈칸을 만들 수 있으면), 나머지 뜻 고르기
    const blanks = rvItems.filter((i) => i.type === "blank").length;
    expect(blanks).toBeLessThanOrEqual(2);
    expect(rvItems.every((i) => i.type === "blank" || i.type === "meaning")).toBe(true);
    expect(JSON.stringify(rv)).not.toMatch(/user_id|"answer"/);

    // 2개 맞히고 3개 틀림 → 맞힌 2개는 상자 1, 틀린 3개는 상자 0 그대로(대기 3)
    await answerAll(U.R, rv.session_id, [true, true, false, false, false]);
    const done = await finish(U.R, rv.session_id);
    expect([done.status, done.kind, done.correct, done.completed]).toEqual(["ok", "review", 2, true]);
    expect([done.xp_sentence, done.xp_bonus]).toEqual([20, 20]);
    const boxes = await rows(
      "select box, count(*)::int n from public.ssong_user_sentences where user_id=$1 group by box order by box",
      [U.R],
    );
    expect(boxes).toEqual([
      { box: 0, n: 3 },
      { box: 1, n: 7 },
    ]);
    expect((await dashboard(U.R)).review_due_sentences).toBe(3);

    // 다음 복습 세트는 남은 3개
    const rv2 = await startReview(U.R);
    expect(rv2.items).toHaveLength(3);
    await answerAll(U.R, rv2.session_id);
    await finish(U.R, rv2.session_id);
    expect(await startReview(U.R)).toEqual({ status: "empty" });
    expect((await dashboard(U.R)).review_due_sentences).toBe(0);

    // 문장 복습 XP 도 문장 퀴즈 상한 버킷에 합산된다
    const total = (await squizXpRows(U.R)).reduce((n, x) => n + x.xp, 0);
    expect(total).toBe(50 + 20 + 20 + 20 + 30 + 20);
    expect((await one("select public.ssong_squiz_xp_today($1, now()) x", [U.R])).x).toBe(total);
  });

  it("복습 기록이 없거나 아직 때가 아니면 empty", async () => {
    expect(await startReview(U.A)).toEqual({ status: "empty" });
  });

  it("상자 낮은 순 → due_at 오래된 순으로 최대 10개", async () => {
    const ids = (await rows("select id from public.ssong_sentences where lang='en' and level=4 order by content_key limit 12")).map(
      (r) => r.id as string,
    );
    // 12개를 직접 넣는다: 앞 6개 상자 2, 뒤 6개 상자 0
    for (const [i, id] of ids.entries()) {
      await db.query(
        "insert into public.ssong_user_sentences (user_id, sentence_id, box, due_at, last_answered_at) values ($1,$2,$3, now() - make_interval(hours => $4), now() - interval '20 days')",
        [U.K, id, i < 6 ? 2 : 0, i],
      );
    }
    await db.query("update public.ssong_user_settings set level=4 where user_id=$1", [U.K]);
    const rv = await startReview(U.K);
    const picked = (await storedItems(rv.session_id)).map((i) => i.sentence_id);
    expect(picked).toHaveLength(10);
    expect(picked.slice(0, 6)).toEqual(ids.slice(6).reverse());
    expect(picked.slice(6)).toEqual(ids.slice(2, 6).reverse());
    await finish(U.K, rv.session_id); // 답하지 않고 마감: 복습 기록은 그대로
    expect(await count("select count(*) c from public.ssong_user_sentences where user_id=$1 and due_at <= now()", [U.K])).toBe(12);
    await db.query("delete from public.ssong_user_sentences where user_id=$1", [U.K]);
    await db.query("update public.ssong_user_settings set level=5 where user_id=$1", [U.K]);
  });
});

describe("마감 ssong_finish_sentence_quiz", () => {
  it("XP: 정답 10 × 개수 + 완료 보너스 20, 결과 목록(뜻과 함께 복기)", async () => {
    const plan = [true, true, true, false, true, true, false, true, true, true];
    const { start: s, result: r } = await playSet(U.A, plan);
    const stored = await storedItems(s.session_id);
    expect(r).toMatchObject({
      status: "ok",
      kind: "quiz",
      total: 10,
      correct: 8,
      answered: 10,
      completed: true,
      xp_sentence: 80,
      xp_bonus: 20,
      xp_total: 100,
      xp_full: 100,
      capped: false,
      daily_cap: 300,
    });
    expect(r.results).toHaveLength(10);
    for (const [i, item] of r.results.entries()) {
      expect(item).toEqual({
        ord: i + 1,
        type: stored[i]!.type,
        sentence: stored[i]!.sentence,
        translation: stored[i]!.translation,
        answered: true,
        correct: plan[i],
      });
    }
    expect(JSON.stringify(r)).not.toContain("user_id");
  });

  it("재마감은 멱등: 저장된 결과 그대로, XP 중복 없음", async () => {
    const sid = (await one("select id from public.ssong_squiz_sessions where user_id=$1 and status='submitted' order by created_at desc limit 1", [U.A])).id;
    const before = await squizXpRows(U.A);
    const again = await finish(U.A, sid);
    expect([again.status, again.xp_total]).toEqual(["already_finished", 100]);
    expect(await squizXpRows(U.A)).toEqual(before);
  });

  it("답하지 않은 문항은 오답, 모두 답하지 않았으면 보너스 없음", async () => {
    const { result: r } = await playSet(U.V, [true, true, null, true, null, true, true, true, true, true]);
    expect([r.correct, r.answered, r.completed, r.xp_sentence, r.xp_bonus]).toEqual([8, 8, false, 80, 0]);
    expect(r.results.filter((x: any) => !x.answered).every((x: any) => !x.correct)).toBe(true);
  });
});

describe("하루 문장 퀴즈 XP 상한 300 (KST, 보너스 먼저)", () => {
  const now = () => new Date().toISOString();

  it("오늘 180 + 만점 세트(120) = 정확히 300 → 그 뒤 세트는 XP 0·행 없음", async () => {
    await addSquizXp(U.C, now(), 180);
    const { result: r } = await playSet(U.C);
    expect([r.xp_sentence, r.xp_bonus, r.capped, r.today_squiz_xp]).toEqual([100, 20, false, 300]);
    const { result: r2 } = await playSet(U.C);
    expect([r2.xp_sentence, r2.xp_bonus, r2.xp_total, r2.xp_full, r2.capped]).toEqual([0, 0, 0, 120, true]);
    expect(await count("select count(*) c from public.ssong_xp_events where squiz_session_id=$1", [r2.session_id])).toBe(0);
  });

  it("오늘 181 + 만점 세트: 보너스 20 먼저, 정답 XP 99", async () => {
    await addSquizXp(U.D, now(), 181);
    const { result: r } = await playSet(U.D);
    expect([r.xp_sentence, r.xp_bonus, r.capped]).toEqual([99, 20, true]);
  });

  it("오늘 299: 남은 1은 보너스로, 정답 XP 0 (행 없음)", async () => {
    await addSquizXp(U.E, now(), 299);
    const { result: r } = await playSet(U.E);
    expect([r.xp_sentence, r.xp_bonus]).toEqual([0, 1]);
    expect(await count("select count(*) c from public.ssong_xp_events where squiz_session_id=$1 and kind='squiz'", [r.session_id])).toBe(0);
  });

  it("어제(KST) 받은 XP 는 오늘 상한에 들어가지 않는다", async () => {
    await addSquizXp(U.Y, new Date(Date.now() - 86400e3).toISOString(), 300);
    const { result: r } = await playSet(U.Y);
    expect([r.xp_total, r.capped]).toEqual([120, false]);
  });

  it("말하기·문장 만들기 XP 와 상한은 서로 독립", async () => {
    // 문장 만들기 상한(300)을 채워도 문장 퀴즈는 그대로 받는다
    const b = (
      await one(
        "insert into public.ssong_build_sessions (user_id, lang, level, purpose, track, items, status, completed, submitted_at) values ($1,'en',3,'daily','daily','[]','submitted',true,now()) returning id",
        [U.I],
      )
    ).id;
    await db.query("insert into public.ssong_xp_events (user_id, build_session_id, kind, xp) values ($1,$2,'build',300)", [U.I, b]);
    const { result: r } = await playSet(U.I);
    expect([r.xp_total, r.capped, r.today_squiz_xp]).toEqual([120, false, 120]);
    expect((await one("select public.ssong_build_xp_today($1, now()) x", [U.I])).x).toBe(300);
  });
});

describe("출석·대시보드", () => {
  it("문장 퀴즈 세트 완료 마감만으로 오늘 출석, 미완료 마감은 출석 아님", async () => {
    let d = await dashboard(U.K);
    expect([d.streak, d.attended_today]).toEqual([0, false]);
    await playSet(U.K, [true, ...Array(9).fill(null)]);
    d = await dashboard(U.K);
    expect(d.attended_today).toBe(false);
    await playSet(U.K, Array(10).fill(false));
    d = await dashboard(U.K);
    expect([d.streak, d.attended_today]).toEqual([1, true]);
  });

  it("대시보드: 기존 필드 유지 + review_due_sentences, 잔디·오늘 XP 에 문장 퀴즈 포함", async () => {
    const d = await dashboard(U.K);
    for (const k of [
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
    ]) {
      expect(d, k).toHaveProperty(k);
    }
    expect(JSON.stringify(d)).not.toContain("user_id");
    // K: 두 세트, 첫 세트는 1문항만 답함 → 답한 서로 다른 문장 11개
    const todayCell = d.grass.find((g: any) => g.date === d.today);
    expect(todayCell.count).toBe(11);
    expect(d.today_xp).toBe(10 + 20);
    // 틀린 10개 + 처음 세트에서 맞힌 1개(내일) → 오늘 대기 10
    expect(d.review_due_sentences).toBe(10);
  });
});

describe("권한·기존 데이터·제약", () => {
  it("새 테이블: RLS 켜짐, 정책 없음, 클라이언트(authenticated·anon) 직접 접근 불가", async () => {
    const tables = ["ssong_squiz_sessions", "ssong_squiz_results", "ssong_user_sentences"];
    const rls = await rows("select relname, relrowsecurity from pg_class where relname = any($1::text[]) order by relname", [tables]);
    expect(rls).toHaveLength(3);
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
      "public.ssong_squiz_rules()",
      "public.ssong_squiz_xp_today(uuid, timestamptz)",
      "public.ssong_squiz_blank(uuid)",
      "public.ssong_squiz_items(uuid[])",
      "public.ssong_squiz_payload(uuid, boolean)",
      "public.ssong_squiz_answer_result(uuid, int, text)",
      "public.ssong_squiz_result(uuid, text)",
      "public.ssong_streak(uuid, timestamptz)",
    ]) {
      expect(await priv(fn, "authenticated"), fn).toBe(false);
      expect(await priv(fn, "anon"), fn).toBe(false);
    }
    for (const fn of [
      "public.ssong_start_sentence_quiz()",
      "public.ssong_start_sentence_review()",
      "public.ssong_answer_sentence_quiz(uuid, int, int)",
      "public.ssong_finish_sentence_quiz(uuid)",
      "public.ssong_get_dashboard()",
    ]) {
      expect(await priv(fn, "authenticated"), fn).toBe(true);
      expect(await priv(fn, "anon"), fn).toBe(false);
    }
    await expect(as(null, "select public.ssong_start_sentence_quiz()", [], "anon")).rejects.toThrow(/permission denied/);
    // 새 RPC 는 모두 SECURITY DEFINER + search_path = ''
    const defs = await rows(
      "select proname, prosecdef, proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and proname in ('ssong_start_sentence_quiz','ssong_start_sentence_review','ssong_answer_sentence_quiz','ssong_finish_sentence_quiz')",
    );
    expect(defs).toHaveLength(4);
    for (const d of defs) {
      expect(d.prosecdef, d.proname).toBe(true);
      expect(d.proconfig, d.proname).toEqual(['search_path=""']);
    }
  });

  it("마이그레이션 전 XP 기록(단어·문장 만들기)은 그대로", async () => {
    const after = await rows(
      "select id, user_id, session_id, speaking_session_id, build_session_id, kind, xp, created_at from public.ssong_xp_events where id = any($1::bigint[]) order by id",
      [xpBefore.map((x) => x.id)],
    );
    expect(after).toEqual(xpBefore);
    expect(new Set(xpBefore.map((x) => x.kind))).toEqual(new Set(["correct", "set_bonus"]));
  });

  it("XP 기록 제약: 세션 id 는 네 가지 중 정확히 하나, 문장 퀴즈 kind 는 문장 퀴즈 세션에만, 세션·종류별 1행", async () => {
    const study = (await one("select id from public.ssong_study_sessions where user_id=$1 limit 1", [U.W])).id;
    const build = (await one("select id from public.ssong_build_sessions where user_id=$1 limit 1", [U.W])).id;
    const squiz = (
      await one(
        "select e.squiz_session_id id from public.ssong_xp_events e where e.user_id=$1 and e.kind='squiz_bonus' limit 1",
        [U.A],
      )
    ).id;
    const ins = (sid: string | null, bld: string | null, sq: string | null, kind: string) =>
      db.query(
        "insert into public.ssong_xp_events (user_id, session_id, build_session_id, squiz_session_id, kind, xp) values ($1,$2,$3,$4,$5,1)",
        [U.W, sid, bld, sq, kind],
      );
    await expect(ins(null, null, null, "squiz")).rejects.toThrow();
    await expect(ins(study, null, squiz, "squiz")).rejects.toThrow();
    await expect(ins(null, build, squiz, "squiz")).rejects.toThrow();
    await expect(ins(study, null, null, "squiz")).rejects.toThrow();
    await expect(ins(null, build, null, "squiz_bonus")).rejects.toThrow();
    await expect(ins(null, null, squiz, "correct")).rejects.toThrow();
    await expect(ins(null, null, squiz, "build")).rejects.toThrow();
    await expect(ins(null, null, squiz, "squiz_bonus")).rejects.toThrow(/unique|duplicate/);
  });

  it("콘텐츠 수는 그대로 (단어·문장 시드를 바꾸지 않음)", async () => {
    expect(await count("select count(*) c from public.ssong_sentences where content_key not like 'test-%'")).toBe(TOTAL_SENTENCES);
    for (const c of CONTENT) {
      expect(await count("select count(*) c from public.ssong_sentences where lang='en' and level=$1", [c.level])).toBe(
        levelCount(c.level),
      );
    }
  });
});
