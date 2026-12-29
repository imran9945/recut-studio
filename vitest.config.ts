import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    coverage: {
      include: ["core/**", "server/**"],
      exclude: ["server/main.ts"],
      thresholds: { lines: 95, branches: 85 },
    },
  },
});
