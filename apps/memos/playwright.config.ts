import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e/.results",
  reporter: "list",
  timeout: 60_000,
  use: { baseURL: "http://localhost:5186", locale: "en-GB", colorScheme: "light" },
  webServer: {
    // The test mode keeps KV and R2 local; the default mode talks to the deployed ones.
    command: "vp dev --mode test --port 5186 --strictPort",
    url: "http://localhost:5186",
    timeout: 120_000,
    env: {
      CF_AIG_TOKEN: "test",
      TAVILY_API_KEY: "test",
      VESPER_TOKEN: "test",
      NODE_OPTIONS: `--import ${import.meta.dirname}/e2e/vesper.ts`,
    },
  },
});
