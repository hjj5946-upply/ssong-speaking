// 콘텐츠 집필 규칙 검사 (로컬 전용, DB 에 접속하지 않는다).
// 사용법:
//   npm run validate:content                 → content/words/en, content/sentences/en 전체 검사
//   옵션 --words <폴더>(기본 content/words/en), --sentences <폴더>(기본 content/sentences/en)
// 규칙이 깨지면 오류 목록을 내고 종료 코드 1 로 끝난다.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { validateContent } from "../src/lib/content/validate.ts";

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const wordsDir = option("--words") ?? "content/words/en";
const sentencesDir = option("--sentences") ?? "content/sentences/en";

function jsonFiles(folder) {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return jsonFiles(path);
    return name.endsWith(".json") ? [path] : [];
  });
}

function load(dir) {
  if (!existsSync(dir)) {
    console.error(`폴더가 없어요: ${dir}`);
    process.exit(1);
  }
  const files = jsonFiles(dir).sort();
  if (files.length === 0) {
    console.error(`JSON 파일이 없어요: ${dir}`);
    process.exit(1);
  }
  return files.map((path) => ({
    path: relative(process.cwd(), path).split("\\").join("/"),
    data: JSON.parse(readFileSync(path, "utf8")),
  }));
}

const words = load(wordsDir);
const sentences = load(sentencesDir);
const errors = validateContent(words, sentences);

const wordCount = words.reduce((n, f) => n + (f.data?.words?.length ?? 0), 0);
const sentenceCount = sentences.reduce((n, f) => n + (f.data?.sentences?.length ?? 0), 0);

if (errors.length > 0) {
  console.error(`규칙 위반 ${errors.length}건:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log(`통과: 단어 ${wordCount}개 (${words.length}개 파일), 문장 ${sentenceCount}개 (${sentences.length}개 파일)`);
