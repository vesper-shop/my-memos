import adapter from "@sveltejs/adapter-cloudflare";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, type Plugin } from "vite-plus";
import tailwindcss from "@tailwindcss/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { voidPlugin } from "void";
import { fileURLToPath } from "node:url";

function cloudflareWorkersShim(): Plugin {
  const voidExternal = /^cloudflare:/.source;
  return {
    name: "memos:cloudflare-workers-shim",
    enforce: "post",
    config(config) {
      for (const options of [config.build?.rollupOptions, config.build?.rolldownOptions]) {
        if (!options || !Array.isArray(options.external)) continue;
        options.external = options.external.map((pattern) =>
          pattern instanceof RegExp && pattern.source === voidExternal
            ? /^cloudflare:(?!workers$)/
            : pattern,
        );
      }
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  envDir: command === "build" ? ".void/build-env" : ".",
  plugins: [
    voidPlugin(),
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: adapter({
        config: "./.void-wrangler.jsonc",
        platformProxy: {
          configPath: "./.void-wrangler.jsonc",
          remoteBindings: mode !== "test",
        },
      }),
    }),
    tailwindcss(),
    cloudflareWorkersShim(),
  ],
  server: { allowedHosts: true },
  test: {
    include: ["src/**/*.test.ts"],
    alias: {
      "cloudflare:workers": fileURLToPath(
        new URL("src/__tests__/fixtures/cloudflare.ts", import.meta.url),
      ),
      "#env": fileURLToPath(new URL("src/__tests__/fixtures/env.ts", import.meta.url)),
    },
    coverage: {
      include: ["src/**/*.ts"],
      exclude: ["**/*.d.ts", "**/__tests__/**"],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
  build: { rolldownOptions: { external: [/\.wasm$/] } },
  ssr: {
    // adapter-cloudflare pre-bundles server dependencies in dev. A bundled copy of SvelteKit breaks
    // redirect() and error(), and dependencies found after startup reload the server mid-request.
    optimizeDeps: {
      entries: ["src/hooks.server.ts", "src/routes/**/+*.{svelte,ts}"],
      exclude: ["@sveltejs/kit"],
    },
    target: "webworker",
    resolve: {
      conditions: ["workerd", "node"],
    },
  },
}));
