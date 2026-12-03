// 퀴즈 유형(M2-B) 마이그레이션 DB 테스트 (PGlite, 실제 DB 접속 없음)
// Supabase 흉내는 review.db.test.ts 와 같다. 퀴즈 유형 마이그레이션(QT) 직전까지 적용 → 이전 형식(type 없는) 미제출 세션을 만들고 → QT 적용.
// 실행: npm test (전체) 또는 npm run test:db (DB 테스트만)
/* eslint-disable @typescript-eslint/no-explicit-any -- DB 행·jsonb 응답을 그대로 다루는 테스트 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIG_DIR = join(__dirname, "..", "migrations");
const QT = "20261208000000_ssong_quiz_types.sql";
const TYPES = ["meaning_choice", "word_choice", "sentence_blank"] as const;

// A: 새 단어 세트, B: 복습 세트, E: 퀴즈 유형 이전에 만든 미제출 세션(이어하기 호환)
const U = {
  A: "aaaaaaaa-0000-4000-8000-000000000001",
  B: "bbbbbbbb-0000-4000-8000-000000000002",
  E: "eeeeeeee-0000-4000-8000-000000000005",
} as const;

const db = new PGlite();
const sql = (file: string) => readFileSync(join(MIG_DIR, file), "utf8");
const rows = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
const one = async (q: string, p: unknown[] = []) => (await rows(q, p))[0];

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
const startReview = (uid: string) => rpc(uid, "select public.ssong_start_review(10) r");
const submit = (uid: string, sid: string, answers: unknown) =>
  rpc(uid, "select public.ssong_submit_answers($1, $2::jsonb) r", [sid, JSON.stringify(answers)]);
const sessionQuiz = async (sid: string) =>
  (await one("select quiz from public.ssong_study_sessions where id=$1", [sid])).quiz as any[];
const pick = async (kind: string, box: number | null, blankOk: boolean, r: number) =>
  (await one("select public.ssong_pick_quiz_type($1, $2, $3, $4) t", [kind, box, blankOk, r])).t as string;
const blank = async (example: string, word: string) =>
  (await one("select public.ssong_blank_example($1, $2) b", [example, word])).b as string | null;
const answersFor = (quiz: any[], wrongCount: number) =>
  quiz.map((q, i) => ({ word_id: q.word_id, choice: i < wrongCount ? (q.answer + 1) % q.choices.length : q.answer }));

let ePending = "";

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
  for (const f of files.filter((f) => f < QT)) await db.exec(sql(f));

  for (const [k, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id) values ($1)", [id]);
    await db.query("insert into public.ssong_profiles (user_id, nickname) values ($1, $2)", [id, `user${k}`]);
    await db.query("insert into public.ssong_user_settings (user_id, lang, purpose, level) values ($1,'en','daily',0)", [
      id,
    ]);
  }

  await db.exec(sql(QT));

  // E: 퀴즈 유형 이전 형식(type 없는) 문제로 만든 미제출 새 단어 세션.
  // 옛 ssong_build_quiz 는 삭제되므로(20261221000000) 새 함수로 만든 뒤 type·sentence 키를 떼어 옛 형식을 흉내 낸다.
  const ids = (await rows("select id from public.ssong_words where lang='en' and level=0 order by content_key limit 5")).map(
    (r) => r.id,
  );
  ePending = (
    await one(
      `insert into public.ssong_study_sessions (user_id, kind, word_ids, quiz, lang, level, purpose)
       values ($1,'new',$2,
         (select jsonb_agg((q - 'type') - 'sentence' order by i)
            from jsonb_array_elements(public.ssong_build_typed_quiz($1, $2, 'new')) with ordinality as t(q, i)),
         'en',0,'daily') returning id`,
      [U.E, ids],
    )
  ).id;
}, 60_000);

describe("유형 선택 ssong_pick_quiz_type", () => {
  it("새 단어: meaning 40 / word 30 / blank 30 (누적 경계)", async () => {
    const cases: [number, string][] = [
      [0, "meaning_choice"],
      [0.399, "meaning_choice"],
      [0.4, "word_choice"],
      [0.699, "word_choice"],
      [0.7, "sentence_blank"],
      [0.9999, "sentence_blank"],
    ];
    for (const [r, t] of cases) expect(await pick("new", null, true, r), `r=${r}`).toBe(t);
    // 새 단어는 상자와 관계없다
    expect(await pick("new", 5, true, 0.5)).toBe("word_choice");
  });

  it("복습 상자 0~1: meaning 70 / word 15 / blank 15, 상자 없음(null)·음수는 0", async () => {
    for (const box of [0, 1, null, -2]) {
      expect(await pick("review", box, true, 0.699)).toBe("meaning_choice");
      expect(await pick("review", box, true, 0.7)).toBe("word_choice");
      expect(await pick("review", box, true, 0.849)).toBe("word_choice");
      expect(await pick("review", box, true, 0.85)).toBe("sentence_blank");
    }
  });

  it("복습 상자 2 이상: 세 유형 같은 비율", async () => {
    for (const box of [2, 3, 5, 9]) {
      expect(await pick("review", box, true, 0.333)).toBe("meaning_choice");
      expect(await pick("review", box, true, 0.334)).toBe("word_choice");
      expect(await pick("review", box, true, 0.666)).toBe("word_choice");
      expect(await pick("review", box, true, 0.667)).toBe("sentence_blank");
    }
  });

  it("빈칸 불가면 sentence_blank 를 빼고 남은 비율로 다시 나눈다", async () => {
    // 새 단어 40:30 → 4/7 경계
    expect(await pick("new", null, false, 0.571)).toBe("meaning_choice");
    expect(await pick("new", null, false, 0.572)).toBe("word_choice");
    expect(await pick("new", null, false, 0.9999)).toBe("word_choice");
    // 복습 상자 2 이상 1:1
    expect(await pick("review", 3, false, 0.499)).toBe("meaning_choice");
    expect(await pick("review", 3, false, 0.5)).toBe("word_choice");
    // 복습 상자 0 70:15 → 70/85 경계
    expect(await pick("review", 0, false, 0.823)).toBe("meaning_choice");
    expect(await pick("review", 0, false, 0.824)).toBe("word_choice");
  });

  it("범위 밖 난수·모르는 종류는 안전한 값", async () => {
    expect(await pick("new", null, true, -1)).toBe("meaning_choice");
    expect(await pick("new", null, true, 1)).toBe("sentence_blank");
    expect(await pick("other", 0, true, 0.9)).toBe("meaning_choice");
  });

  it("random() 으로 2만 번 고르면 비율이 규칙과 맞다 (±2%p)", async () => {
    const ratio = async (kind: string, box: number) => {
      const r = await rows(
        `select t, count(*)::float / 20000 p
           from (select public.ssong_pick_quiz_type($1, $2, true, random()) t from generate_series(1, 20000)) x
          group by t`,
        [kind, box],
      );
      return Object.fromEntries(r.map((x) => [x.t, x.p]));
    };
    const close = (got: Record<string, number>, want: Record<string, number>) => {
      for (const t of TYPES) expect(Math.abs((got[t] ?? 0) - (want[t] ?? 0)), t).toBeLessThan(0.02);
    };
    close(await ratio("new", 0), { meaning_choice: 0.4, word_choice: 0.3, sentence_blank: 0.3 });
    close(await ratio("review", 1), { meaning_choice: 0.7, word_choice: 0.15, sentence_blank: 0.15 });
    close(await ratio("review", 4), { meaning_choice: 1 / 3, word_choice: 1 / 3, sentence_blank: 1 / 3 });
    // 2만 행 x 3번을 PGlite 에서 돌리므로 기본 5초로는 모자랄 때가 있다 (테스트 파일을 여러 개 동시에 돌릴 때)
  }, 60_000);
});

describe("예문 빈칸 ssong_blank_example", () => {
  it("철자 그대로일 때만, 대소문자 무시, 모든 위치", async () => {
    expect(await blank("I eat an apple.", "apple")).toBe("I eat an ____.");
    expect(await blank("Apple pie is good.", "apple")).toBe("____ pie is good.");
    expect(await blank("I like this. THIS is mine.", "this")).toBe("I like ____. ____ is mine.");
    expect(await blank("Get up early.", "get up")).toBe("____ early.");
  });

  it("활용형·다른 단어 속은 null (추정하지 않는다)", async () => {
    expect(await blank("I eat apples.", "apple")).toBeNull();
    expect(await blank("She runs fast.", "run")).toBeNull();
    expect(await blank("I ate an apple.", "eat")).toBeNull();
  });

  it("단어 경계: 다른 단어의 일부·아포스트로피·하이픈으로 이어진 경우는 아니다", async () => {
    expect(await blank("Pineapple!", "apple")).toBeNull();
    expect(await blank("I can't go.", "can")).toBeNull();
    expect(await blank("The check-in desk.", "check")).toBeNull();
    expect(await blank("Cats are cute.", "cat")).toBeNull();
    expect(await blank("She ran (fast).", "fast")).toBe("She ran (____).");
    expect(await blank("It's 3 o'clock.", "o'clock")).toBe("It's 3 ____.");
    expect(await blank("Send an e-mail now.", "e-mail")).toBe("Send an ____ now.");
  });

  it("단어 속 기호는 정규식으로 해석하지 않는다", async () => {
    expect(await blank("Mr. Kim is here.", "mr.")).toBe("____ Kim is here.");
    expect(await blank("axb c", "a.b")).toBeNull();
    expect(await blank("c++ rocks", "c++")).toBeNull();
    expect(await blank("x^y", "x^y")).toBeNull();
  });
});

describe("문제 만들기 ssong_build_question", () => {
  it("유형별: 정답 1개, 보기 4개 중복 없음(대소문자 무시), 오답은 정답과 같은 단어·같은 뜻이 아니다", async () => {
    const words = await rows(
      "select id, word, meaning_ko, example from public.ssong_words where lang='en' order by content_key",
    );
    const byWord = new Map(words.map((w) => [w.word.toLowerCase(), w]));
    const meaningsOf = (word: string) => words.filter((w) => w.word.toLowerCase() === word.toLowerCase()).map((w) => w.meaning_ko);
    for (const w of words) {
      for (const t of TYPES) {
        const q = (await one("select public.ssong_build_question($1, $2) q", [w.id, t])).q;
        const blankOk = (await blank(w.example, w.word)) !== null;
        const type = t === "sentence_blank" && !blankOk ? "word_choice" : t;
        expect(q.type, `${w.word}/${t}`).toBe(type);
        expect(q.choices).toHaveLength(4);
        const right = type === "meaning_choice" ? w.meaning_ko : w.word;
        expect(q.choices[q.answer]).toBe(right);
        const keys = q.choices.map((c: string) => (type === "meaning_choice" ? c : c.toLowerCase()));
        expect(new Set(keys).size, `${w.word}/${t} ${q.choices}`).toBe(4);
        const wrong = q.choices.filter((_: string, i: number) => i !== q.answer);
        if (type === "meaning_choice") {
          expect(wrong).not.toContain(w.meaning_ko);
        } else {
          for (const c of wrong) {
            expect(c.toLowerCase()).not.toBe(w.word.toLowerCase());
            expect(byWord.has(c.toLowerCase())).toBe(true);
            expect(meaningsOf(c)).not.toContain(w.meaning_ko);
          }
        }
        if (type === "sentence_blank") {
          expect(q.sentence).toBe(await blank(w.example, w.word));
          expect(q.sentence).toContain("____");
        } else {
          expect("sentence" in q).toBe(false);
        }
      }
    }
  }, 120_000);

  it("시드 단어 중 빈칸 가능한 비율 (참고용 기록)", async () => {
    const r = await one(
      "select count(*) filter (where public.ssong_blank_example(example, word) is not null)::int ok, count(*)::int n from public.ssong_words where lang='en'",
    );
    expect(r.n).toBe(390);
    expect(r.ok).toBeGreaterThan(0);
    console.info(`빈칸 가능 단어 ${r.ok} / ${r.n}`);
  });
});

describe("새 단어 세트", () => {
  let s: any;
  let quiz: any[];

  it("시작: 문제마다 type, 정답 번호 없음, 유형별 필드만(단어 보기 문제에 단어·원문 예문 없음)", async () => {
    s = await startNew(U.A);
    expect([s.status, s.kind, s.questions.length]).toEqual(["ok", "new", 10]);
    expect(JSON.stringify(s.questions)).not.toContain('"answer"');
    quiz = await sessionQuiz(s.session_id);
    const words = new Map(
      (await rows("select id, word, meaning_ko, example, example_ko from public.ssong_words")).map((w) => [w.id, w]),
    );
    const byId = new Map(quiz.map((q) => [q.word_id, q]));
    for (const q of s.questions) {
      const stored = byId.get(q.word_id);
      const w = words.get(q.word_id);
      expect(TYPES).toContain(q.type);
      expect(q.type).toBe(stored.type);
      expect(q.choices).toEqual(stored.choices);
      if (q.type === "meaning_choice") {
        expect(Object.keys(q).sort()).toEqual(["choices", "type", "word", "word_id"]);
        expect(q.word).toBe(w.word);
      } else if (q.type === "word_choice") {
        expect(Object.keys(q).sort()).toEqual(["choices", "meaning", "type", "word_id"]);
        expect(q.meaning).toBe(w.meaning_ko);
      } else {
        expect(Object.keys(q).sort()).toEqual(["choices", "sentence", "sentence_ko", "type", "word_id"]);
        expect(q.sentence).toBe(await blank(w.example, w.word));
        expect(q.sentence_ko).toBe(w.example_ko);
        expect(q.sentence.toLowerCase()).not.toMatch(new RegExp(`(^|[^a-z])${w.word.toLowerCase()}([^a-z]|$)`));
      }
    }
    // 이어하기: 같은 문제·같은 유형
    const again = await startNew(U.A);
    expect([again.session_id, again.resumed]).toEqual([s.session_id, true]);
    expect(again.questions).toEqual(s.questions);
  });

  it("제출: 유형별 서버 판정, 기록의 quiz_type = 실제 유형, XP·복습 규칙은 그대로", async () => {
    const answers = answersFor(quiz, 3);
    const res = await submit(U.A, s.session_id, answers);
    expect([res.status, res.total, res.correct]).toEqual(["ok", 10, 7]);
    expect([res.xp_correct, res.xp_bonus, res.xp_total]).toEqual([70, 20, 90]);
    const logs = await rows("select word_id, quiz_type, is_correct, choice from public.ssong_study_logs where session_id=$1", [
      s.session_id,
    ]);
    const byId = new Map(quiz.map((q, i) => [q.word_id, { q, i }]));
    for (const l of logs) {
      const { q, i } = byId.get(l.word_id)!;
      expect(l.quiz_type).toBe(q.type);
      expect(l.is_correct).toBe(i >= 3);
      expect(l.choice).toBe(answers[i]!.choice);
    }
    const uw = await rows("select word_id, box from public.ssong_user_words where user_id=$1", [U.A]);
    for (const u of uw) expect(u.box).toBe(byId.get(u.word_id)!.i >= 3 ? 1 : 0);
  });

  it("여러 세트를 만들면 세 유형이 모두 나온다", async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 6 && seen.size < 3; i += 1) {
      const n = await startNew(U.A);
      if (n.status !== "ok") break;
      for (const q of n.questions) seen.add(q.type);
      await submit(U.A, n.session_id, answersFor(await sessionQuiz(n.session_id), 0));
    }
    expect([...seen].sort()).toEqual([...TYPES].sort());
  });
});

describe("복습 세트", () => {
  it("상자별 비율: 상자 0~1 은 뜻 고르기 위주, 2 이상은 고르게 (빈칸 가능한 단어로 표본 확인)", async () => {
    const ids = (
      await rows(
        "select id from public.ssong_words where lang='en' and public.ssong_blank_example(example, word) is not null order by content_key limit 20",
      )
    ).map((r) => r.id);
    expect(ids).toHaveLength(20);
    for (const [i, id] of ids.entries()) {
      await db.query(
        "insert into public.ssong_user_words (user_id, word_id, box, due_at, last_answered_at) values ($1,$2,$3, now() - interval '1 day', now() - interval '2 days')",
        [U.B, id, i < 10 ? i % 2 : 2 + (i % 4)],
      );
    }
    const counts = { low: {} as Record<string, number>, high: {} as Record<string, number> };
    const lowIds = new Set(ids.slice(0, 10));
    for (let n = 0; n < 150; n += 1) {
      const quiz = (await one("select public.ssong_build_typed_quiz($1, $2, 'review') q", [U.B, ids])).q as any[];
      expect(quiz).toHaveLength(20);
      for (const q of quiz) {
        const bucket = lowIds.has(q.word_id) ? counts.low : counts.high;
        bucket[q.type] = (bucket[q.type] ?? 0) + 1;
      }
    }
    const share = (b: Record<string, number>, t: string) => (b[t] ?? 0) / 1500;
    expect(Math.abs(share(counts.low, "meaning_choice") - 0.7)).toBeLessThan(0.05);
    expect(Math.abs(share(counts.low, "word_choice") - 0.15)).toBeLessThan(0.05);
    for (const t of TYPES) expect(Math.abs(share(counts.high, t) - 1 / 3), t).toBeLessThan(0.05);
  }, 120_000);

  it("시작·제출: type 포함·정답 미노출, 판정과 기록 유형", async () => {
    const r = await startReview(U.B);
    expect([r.status, r.kind, r.questions.length, r.words]).toEqual(["ok", "review", 10, []]);
    expect(JSON.stringify(r.questions)).not.toContain('"answer"');
    for (const q of r.questions) {
      expect(TYPES).toContain(q.type);
      if (q.type !== "meaning_choice") expect("word" in q).toBe(false);
    }
    const quiz = await sessionQuiz(r.session_id);
    const res = await submit(U.B, r.session_id, answersFor(quiz, 2));
    expect([res.status, res.total, res.correct]).toEqual(["ok", 10, 8]);
    const logs = await rows("select word_id, quiz_type from public.ssong_study_logs where session_id=$1", [r.session_id]);
    const types = new Map(quiz.map((q) => [q.word_id, q.type]));
    for (const l of logs) expect(l.quiz_type).toBe(types.get(l.word_id));
  });
});

describe("이전 세션 호환 (type 없는 문제)", () => {
  it("이어하기는 meaning_choice 로 내보내고, 제출 기록도 meaning_choice", async () => {
    const quiz = await sessionQuiz(ePending);
    expect(quiz.every((q) => !("type" in q))).toBe(true);
    const s = await startNew(U.E);
    expect([s.session_id, s.resumed]).toEqual([ePending, true]);
    for (const q of s.questions) {
      expect(q.type).toBe("meaning_choice");
      expect(Object.keys(q).sort()).toEqual(["choices", "type", "word", "word_id"]);
    }
    const res = await submit(U.E, ePending, answersFor(quiz, 1));
    expect([res.status, res.total, res.correct]).toEqual(["ok", 5, 4]);
    const logs = await rows("select distinct quiz_type from public.ssong_study_logs where session_id=$1", [ePending]);
    expect(logs).toEqual([{ quiz_type: "meaning_choice" }]);
  });
});

describe("제약·권한", () => {
  it("quiz_type 은 세 유형만 허용", async () => {
    const sid = (await one("select id from public.ssong_study_sessions where user_id=$1 limit 1", [U.A])).id;
    const wid = (await one("select id from public.ssong_words where level=5 limit 1")).id;
    await expect(
      db.query(
        "insert into public.ssong_study_logs (user_id, word_id, session_id, quiz_type, is_correct) values ($1,$2,$3,'spelling',true)",
        [U.A, wid, sid],
      ),
    ).rejects.toThrow(/ssong_study_logs_quiz_type_check/);
  });

  it("새 내부 함수는 anon·authenticated 가 실행할 수 없다", async () => {
    for (const q of [
      "select public.ssong_pick_quiz_type('new', 0, true, 0.5)",
      "select public.ssong_blank_example('a b', 'a')",
      "select public.ssong_build_question(gen_random_uuid(), 'word_choice')",
      "select public.ssong_build_typed_quiz(gen_random_uuid(), array[]::uuid[], 'new')",
      "select public.ssong_session_payload(gen_random_uuid(), false)",
    ]) {
      await expect(as(U.A, q), q).rejects.toThrow(/permission denied/);
      await expect(as(null, q, [], "anon"), q).rejects.toThrow(/permission denied/);
    }
  });

  it("RPC 권한 유지: authenticated 만, SECURITY DEFINER + search_path 고정", async () => {
    for (const q of ["select public.ssong_start_session(10)", "select public.ssong_start_review(10)"]) {
      await expect(as(null, q, [], "anon"), q).rejects.toThrow(/permission denied/);
    }
    const defs = await rows(
      `select proname, prosecdef, proconfig from pg_proc
        where proname in ('ssong_start_session','ssong_start_review','ssong_submit_answers','ssong_session_payload',
                          'ssong_build_question','ssong_build_typed_quiz')`,
    );
    expect(defs).toHaveLength(6);
    for (const d of defs) expect([d.proname, d.prosecdef, d.proconfig]).toEqual([d.proname, true, ['search_path=""']]);
    const pure = await rows(
      "select proname, proconfig from pg_proc where proname in ('ssong_pick_quiz_type','ssong_blank_example')",
    );
    for (const d of pure) expect(d.proconfig).toEqual(['search_path=""']);
    const rls = await rows(
      "select relname, relrowsecurity from pg_class where relname like 'ssong\\_%' and relkind = 'r' order by relname",
    );
    expect(rls.every((r) => r.relrowsecurity)).toBe(true);
  });

  it("마이그레이션은 ssong_ 객체만 건드린다", () => {
    const text = sql(QT)
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");
    for (const m of text.matchAll(/\b(alter|drop)\s+(table|function|constraint|policy)\s+(?:if exists\s+)?([\w.]+)/gi)) {
      expect(m[3], m[0]).toMatch(/^(public\.)?ssong_/);
    }
    expect(text).not.toMatch(/\btruncate\b|\bdelete\s+from\b|\bdrop\s+(table|function|policy|schema)\b/i);
  });
});
