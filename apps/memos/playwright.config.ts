import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/app.ts",
  outputDir: "e2e/.results",
  reporter: "list",
  timeout: 60_000,
  use: { baseURL: process.env.E2E_URL, locale: "en-GB", colorScheme: "light" },
});
