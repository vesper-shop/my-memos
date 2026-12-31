import { createTestApp } from "void/testing";
import { fakeFetch } from "./vesper.ts";

export default async function startApp() {
  globalThis.fetch = fakeFetch;
  const app = await createTestApp({
    vars: { CF_AIG_TOKEN: "test", TAVILY_API_KEY: "test", VESPER_TOKEN: "test" },
  });
  process.env.E2E_URL = app.url.origin;
  return () => app.dispose();
}
