// 공유 Supabase DB 스냅샷 (읽기 전용). 마이그레이션 적용 전후를 같은 기준으로 비교하기 위한 도구다.
//
// 사용법:
//   npm run db:snapshot                 → 표로 출력
//   npm run db:snapshot -- --json       → 같은 값을 JSON 한 덩이로 출력 (적용 전후 diff 용)
//
// 안전 규칙 (CLAUDE.md 8·9절):
//   - 접속 주소는 환경변수 DATABASE_URL 에서만 읽고, 화면·로그·JSON 어디에도 출력하지 않는다.
//   - 모든 조회는 `begin transaction read only` 안에서 하고 끝나면 `rollback` 한다. 쓰기 문장이 없다.
//   - 토이 프로젝트 객체는 "변하지 않았는지" 확인하려고 개수와 md5 만 읽는다(내용을 찍지 않는다).
//   - 이 스크립트는 앱 번들·정적 export 와 무관하다. CI(deploy.yml)는 실행하지 않는다.
//
// md5 계산식은 docs/02-architecture.md 의 "적용 전후 검증 기준값" 을 그대로 옮긴 것이다.
// 값이 비어 있을 수 있는 열(column_default, qual, with_check)은 concat() 으로 이어 붙이므로
// NULL 은 빈 문자열로 들어간다.
import pg from "pg";
import { pathToFileURL } from "node:url";

// docs/02-architecture.md 에 적힌 현재 기준값. 같으면 "=", 다르면 "다름" 으로 표시한다.
const BASELINE = {
  words618: "5ad69fadb0cf39a9ea0cbb6348961bc1",
  sentences250: "019342d413b7e4593222406785da3cdf",
  sentences370: "b716acd2875f1977f315eb633a8abb3a",
  sentences600: "ef0223fd4caa56660d7038c50e46017d",
  sentenceIds370: "60594dd3268e11dbc8ba1dbd80139ca6",
  toyTables: "8:e8a412469c4080894277e4470758aa5e",
  toyColumns: "40:24730e0fcc8faf0c005b91db217bbd25",
  toyPolicies: "22:25f6a315e00b74d8e87cbd38abf1f207",
  toyFunctions: "3:e490566e00e03375ed137ed3f9fb9e86",
};

// ---- 조회 (모두 읽기 전용) ----

export const Q = {
  history:
    "select count(*)::int n, coalesce(max(version), '(없음)') last from supabase_migrations.schema_migrations",

  // ssong_ 테이블별 행 수 + RLS. 읽기 전용 트랜잭션에서도 쓸 수 있게 query_to_xml 로 센다
  tables: `
    select c.relname as name,
           c.relrowsecurity as rls,
           (xpath('/row/c/text()', query_to_xml(format('select count(*) c from public.%I', c.relname), false, true, '')))[1]::text::bigint as rows
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'ssong\\_%'
     order by c.relname`,

  functions: `
    select count(*)::int as total,
           count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute'))::int as auth_exec,
           count(*) filter (where has_function_privilege('anon', p.oid, 'execute'))::int as anon_exec,
           md5(string_agg(p.oid::regprocedure::text, ',' order by p.oid::regprocedure::text)) as signatures_md5
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'ssong\\_%'`,

  // 토이 객체 4범주: ssong_ 이 아닌 public 객체. 개수와 md5 만 본다
  toyTables: `
    select count(*)::int as n,
           md5(string_agg(c.relname || c.relkind::text || c.relrowsecurity::text, ',' order by c.relname)) as md5
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') and c.relname not like 'ssong\\_%'`,

  toyColumns: `
    select count(*)::int as n,
           md5(string_agg(
             concat(table_name, '.', column_name, ':', data_type, ':', is_nullable, ':', column_default),
             ',' order by table_name, column_name)) as md5
      from information_schema.columns
     where table_schema = 'public' and table_name not like 'ssong\\_%'`,

  toyPolicies: `
    select count(*)::int as n,
           md5(string_agg(
             concat(tablename, '.', policyname, ':', cmd, ':', qual, ':', with_check),
             ',' order by tablename, policyname)) as md5
      from pg_policies
     where schemaname = 'public' and tablename not like 'ssong\\_%'`,

  toyFunctions: `
    select count(*)::int as n,
           md5(string_agg(
             p.oid::regprocedure::text || ':' || md5(p.prosrc),
             ',' order by p.oid::regprocedure::text)) as md5
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname not like 'ssong\\_%'`,

  activity: `
    select (select count(*) from public.ssong_profiles)::int as profiles,
           (select count(*) from public.ssong_user_settings)::int as settings,
           (select count(*) from public.ssong_friendships)::int as friendships,
           (select count(*) from public.ssong_xp_events)::int as xp_events,
           (select coalesce(sum(xp), 0) from public.ssong_xp_events)::int as xp_total,
           (select count(*) from public.ssong_study_sessions)::int as word_sessions,
           (select count(*) from public.ssong_speaking_sessions)::int as speaking_sessions,
           (select count(*) from public.ssong_build_sessions)::int as build_sessions,
           (select count(*) from public.ssong_squiz_sessions)::int as squiz_sessions,
           (select count(*) from public.ssong_user_words)::int as srs_words,
           (select count(*) from public.ssong_user_sentences)::int as srs_sentences`,

  xpKinds: "select kind, count(*)::int n, sum(xp)::int xp from public.ssong_xp_events group by kind order by kind",

  content: `
    select
      (select md5(string_agg(
                concat(content_key, '|', word, '|', meaning_ko, '|', example, '|', example_ko),
                chr(10) order by content_key))
         from (select * from public.ssong_words order by created_at, content_key limit 618) w) as words618,
      (select md5(string_agg(concat(content_key, '|', sentence, '|', translation), chr(10) order by content_key))
         from (select * from public.ssong_sentences order by created_at, content_key limit 250) s) as sentences250,
      (select md5(string_agg(concat(content_key, '|', sentence, '|', translation), chr(10) order by content_key))
         from (select * from public.ssong_sentences order by created_at, content_key limit 370) s) as sentences370,
      (select md5(string_agg(concat(content_key, '|', sentence, '|', translation), chr(10) order by content_key))
         from (select * from public.ssong_sentences order by created_at, content_key limit 600) s) as sentences600,
      (select md5(string_agg(id::text, ',' order by content_key))
         from (select * from public.ssong_sentences order by created_at, content_key limit 370) s) as sentence_ids370`,

  counts: `
    select (select count(*) from public.ssong_words)::int as words,
           (select count(*) from public.ssong_word_tracks)::int as word_tracks,
           (select count(*) from public.ssong_sentences)::int as sentences,
           (select count(*) from public.ssong_sentence_tracks)::int as sentence_tracks`,
};

// ---- 표 출력 ----

const width = (s) => [...String(s)].reduce((n, ch) => n + (/[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠]/.test(ch) ? 2 : 1), 0);
const pad = (s, n) => String(s) + " ".repeat(Math.max(0, n - width(s)));

function table(headers, rows) {
  const w = headers.map((h, i) => Math.max(width(h), ...rows.map((r) => width(r[i] ?? ""))));
  const line = (cells) => "| " + cells.map((c, i) => pad(c ?? "", w[i])).join(" | ") + " |";
  console.log(line(headers));
  console.log("|" + w.map((n) => "-".repeat(n + 2)).join("|") + "|");
  for (const r of rows) console.log(line(r));
  console.log("");
}

const mark = (actual, expected) => (actual === expected ? "=" : "다름 (기준 " + expected + ")");

export function print(snap) {
  console.log("# 쏭스피킹 DB 스냅샷 (읽기 전용)");
  console.log("읽은 시각: " + snap.readAt + "  /  접속 주소는 출력하지 않습니다");
  console.log("");

  console.log("## 마이그레이션 이력");
  table(["건수", "마지막 번호"], [[snap.history.n, snap.history.last]]);

  console.log("## ssong_ 테이블 행 수");
  table(
    ["테이블", "행 수", "RLS"],
    snap.tables.map((t) => [t.name, t.rows, t.rls ? "켜짐" : "**꺼짐**"]),
  );
  const rlsOn = snap.tables.filter((t) => t.rls).length;
  console.log("테이블 " + snap.tables.length + "개 중 RLS 켜짐 " + rlsOn + "개" + (rlsOn === snap.tables.length ? "" : "  ← 확인 필요"));
  console.log("");

  console.log("## ssong_ 함수");
  table(
    ["전체", "authenticated 실행", "anon 실행", "서명 목록 md5"],
    [[snap.functions.total, snap.functions.auth_exec, snap.functions.anon_exec, snap.functions.signatures_md5]],
  );

  console.log("## 토이 객체 4범주 (ssong_ 이 아닌 public 객체)");
  table(
    ["범주", "개수", "md5", "기준값 비교"],
    [
      ["테이블·뷰", snap.toy.tables.n, snap.toy.tables.md5, mark(snap.toy.tables.n + ":" + snap.toy.tables.md5, BASELINE.toyTables)],
      ["컬럼", snap.toy.columns.n, snap.toy.columns.md5, mark(snap.toy.columns.n + ":" + snap.toy.columns.md5, BASELINE.toyColumns)],
      ["정책", snap.toy.policies.n, snap.toy.policies.md5, mark(snap.toy.policies.n + ":" + snap.toy.policies.md5, BASELINE.toyPolicies)],
      ["함수", snap.toy.functions.n, snap.toy.functions.md5, mark(snap.toy.functions.n + ":" + snap.toy.functions.md5, BASELINE.toyFunctions)],
    ],
  );

  console.log("## 콘텐츠 수와 내용 md5");
  table(
    ["항목", "값"],
    [
      ["단어", snap.counts.words],
      ["단어 트랙 연결", snap.counts.word_tracks],
      ["문장", snap.counts.sentences],
      ["문장 트랙 연결", snap.counts.sentence_tracks],
    ],
  );
  table(
    ["기준", "md5", "기준값 비교"],
    [
      ["처음 618단어 내용", snap.content.words618, mark(snap.content.words618, BASELINE.words618)],
      ["처음 250문장 내용", snap.content.sentences250, mark(snap.content.sentences250, BASELINE.sentences250)],
      ["처음 370문장 내용", snap.content.sentences370, mark(snap.content.sentences370, BASELINE.sentences370)],
      ["전체 600문장 내용", snap.content.sentences600, mark(snap.content.sentences600, BASELINE.sentences600)],
      ["처음 370문장 id 목록", snap.content.sentence_ids370, mark(snap.content.sentence_ids370, BASELINE.sentenceIds370)],
    ],
  );

  console.log("## 사용자 활동");
  const a = snap.activity;
  table(
    ["항목", "값"],
    [
      ["프로필", a.profiles],
      ["학습 설정", a.settings],
      ["친구 관계(양방향 행)", a.friendships],
      ["XP 기록", a.xp_events + " (합계 " + a.xp_total + " XP)"],
      ["단어 세션(새 단어+복습)", a.word_sessions],
      ["말하기 세션", a.speaking_sessions],
      ["문장 만들기 세션", a.build_sessions],
      ["문장 퀴즈·복습 세션", a.squiz_sessions],
      ["복습 대상 단어 기록", a.srs_words],
      ["복습 대상 문장 기록", a.srs_sentences],
    ],
  );

  if (snap.xpKinds.length > 0) {
    console.log("## XP 종류별");
    table(
      ["kind", "건수", "XP 합계"],
      snap.xpKinds.map((r) => [r.kind, r.n, r.xp]),
    );
  }
}

// ---- 실행 ----

/** 읽기 전용 트랜잭션 안에서 모든 값을 한 번에 읽는다 */
export async function readSnapshot(query) {
  const get = async (q) => (await query(q)).rows[0];
  return {
    readAt: new Date().toISOString(),
    history: await get(Q.history),
    tables: (await query(Q.tables)).rows.map((r) => ({ ...r, rows: Number(r.rows) })),
    functions: await get(Q.functions),
    toy: {
      tables: await get(Q.toyTables),
      columns: await get(Q.toyColumns),
      policies: await get(Q.toyPolicies),
      functions: await get(Q.toyFunctions),
    },
    counts: await get(Q.counts),
    content: await get(Q.content),
    activity: await get(Q.activity),
    xpKinds: (await query(Q.xpKinds)).rows,
  };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL 환경변수가 없어요. .env.local 의 값을 셸에 넣고 실행해 주세요 (값은 출력하지 않습니다).");
    process.exit(1);
  }
  const client = new pg.Client({
    connectionString: url,
    // Supabase 는 TLS 를 요구한다. 접속 문자열에 sslmode 가 있으면 그 설정을 따른다
    ...(/sslmode=/.test(url) ? {} : { ssl: { rejectUnauthorized: false } }),
    application_name: "ssong-db-snapshot",
  });
  try {
    await client.connect();
    await client.query("begin transaction read only");
    const snap = await readSnapshot((q) => client.query(q));
    await client.query("rollback");
    if (process.argv.includes("--json")) console.log(JSON.stringify(snap, null, 2));
    else print(snap);
  } catch (error) {
    // 오류 메시지에 접속 주소가 섞여 나가지 않게 메시지만 쓴다
    console.error("스냅샷을 읽지 못했어요: " + (error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

// 직접 실행했을 때만 접속한다 (가져다 쓸 때는 Q·readSnapshot·print 만 쓴다)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
