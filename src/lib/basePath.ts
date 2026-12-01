// 빌드 시점에 주입되는 하위 경로 (로컬은 빈 값, GitHub Pages는 /저장소명)
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
