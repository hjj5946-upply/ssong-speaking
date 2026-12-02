import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  test: {
    environment: "node",
    // supabase/tests: 마이그레이션 DB 테스트(PGlite, 메모리 DB. 실제 DB 접속 없음)
    include: ["src/**/*.test.ts", "supabase/tests/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@content": fileURLToPath(new URL("./content", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
