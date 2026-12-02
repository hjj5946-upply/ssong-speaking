// 문장 시드 SQL 생성 (로컬 전용, DB 에 접속하지 않는다). 단어 시드(gen-word-seed.mjs)와 같은 사용법.
// 사용법:
//   npm run seed:sentences                                   → SQL 을 화면에 출력(미리보기)
//   npm run seed:sentences -- --out supabase/migrations/<타임스탬프>_ssong_sentences_seed.sql
//   옵션 --dir <폴더>(기본 content/sentences), --allow-dev(dev:true 파일 허용, 검증용)
// 생성한 마이그레이션은 CLAUDE.md 8절 절차(SQL 보고 → 승인 → db push)로만 적용한다.
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { buildSentenceSeedSql, validateSentenceSeedFiles } from "../src/lib/speaking/sentenceSeed.ts";

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const dir = option("--dir") ?? "content/sentences";
const out = option("--out");
const allowDev = args.includes("--allow-dev");

function jsonFiles(folder) {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return jsonFiles(path);
    return name.endsWith(".json") ? [path] : [];
  });
}

if (!existsSync(dir)) {
  console.error(`폴더가 없어요: ${dir}`);
  process.exit(1);
}
const inputs = jsonFiles(dir)
  .sort()
  .map((path) => ({ path: relative(process.cwd(), path).split("\\").join("/"), data: JSON.parse(readFileSync(path, "utf8")) }));
if (inputs.length === 0) {
  console.error(`JSON 파일이 없어요: ${dir}`);
  process.exit(1);
}

const errors = validateSentenceSeedFiles(inputs, { allowDev });
if (errors.length > 0) {
  console.error("형식 오류:\n- " + errors.join("\n- "));
  process.exit(1);
}

const { sql, sentenceCount, trackCount } = buildSentenceSeedSql(
  inputs.map((i) => i.data),
  inputs.map((i) => i.path),
);
if (out) {
  writeFileSync(out, sql);
  console.error(`생성: ${out} (문장 ${sentenceCount}개, 트랙 연결 ${trackCount}개, 파일 ${inputs.length}개)`);
} else {
  process.stdout.write(sql);
  console.error(`미리보기 (문장 ${sentenceCount}개, 트랙 연결 ${trackCount}개, 파일 ${inputs.length}개)`);
}
