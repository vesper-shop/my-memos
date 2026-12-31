import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    cache: true,
  },
  test: {
    environment: "node",
    include: ["packages/**/__tests__/*.test.ts"],
    coverage: {
      include: ["packages/*/src/**/*.ts"],
      exclude: ["**/*.d.ts", "**/__tests__/**"],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
  lint: {
    ignorePatterns: [
      "CLAUDE.md",
      "**/dist/**",
      "**/.void/**",
      "**/.cloudflare/**",
      "**/.svelte-check/**",
    ],
  },
  fmt: {
    indent: "tab",
    ignorePatterns: [
      "CLAUDE.md",
      "**/dist/**",
      "**/.void/**",
      "**/.cloudflare/**",
      "**/.svelte-check/**",
      "apps/memos/void.lock.json",
    ],
    svelte: true,
  },
});
