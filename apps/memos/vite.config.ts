import tailwindcss from "@tailwindcss/vite";
import { voidSvelte } from "@void/svelte/plugin";
import { voidPlugin } from "void";
import { defineConfig } from "vite-plus";
import { fileURLToPath } from "node:url";

export default defineConfig(({ mode }) => ({
  plugins: [voidPlugin({ remoteBindings: mode !== "test" }), voidSvelte(), tailwindcss()],
  build: { rolldownOptions: { output: { codeSplitting: true } } },
  test: {
    include: ["src/**/*.test.ts"],
    alias: {
      "cloudflare:workers": fileURLToPath(
        new URL("src/__tests__/fixtures/cloudflare.ts", import.meta.url),
      ),
      "#env": fileURLToPath(new URL("src/__tests__/fixtures/env.ts", import.meta.url)),
    },
    coverage: {
      include: ["src/**/*.ts", "routes/**/*.ts", "pages/**/*.ts", "middleware/**/*.ts"],
      exclude: ["**/*.d.ts", "**/__tests__/**"],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
}));
