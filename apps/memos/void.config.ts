import { defineConfig } from "void/config";

export default defineConfig({
  target: "cloudflare",
  head: {
    htmlAttrs: { lang: "zh-CN", "data-theme": "my-memos" },
    meta: [
      { charset: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { property: "og:site_name", content: "My Memos" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    link: [
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      { rel: "alternate", type: "application/rss+xml", title: "My Memos RSS", href: "/rss.xml" },
    ],
    script: [
      {
        innerHTML: `(function () {
  var t = localStorage.getItem("my-memos:theme");
  var dark = t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  if (dark) document.documentElement.classList.add("dark");
})();`,
      },
    ],
  },
  inference: { build: "pnpm run build" },
  routing: {
    typedRoutes: true,
    redirects: { "/favicon.ico": { to: "/favicon.png", status: 301 } },
  },
  cloudflare: {
    name: "my-memos",
    compatibility_date: "2026-08-01",
    compatibility_flags: ["nodejs_compat", "nodejs_als", "global_fetch_strictly_public"],
    upload_source_maps: true,
    workers_dev: false,
    vars: { OWNER_ID: "H28WOLHjZncQc43RDsdqapZN1CuP5war" },
    preview_urls: false,
    routes: [
      {
        pattern: "memos.kawa.ee",
        custom_domain: true,
      },
    ],
    kv_namespaces: [
      {
        binding: "MEMOS_CACHE",
        id: "5f04d490f46b4459b32d8e735f95dfd5",
        remote: true,
      },
    ],
    r2_buckets: [
      {
        binding: "MEMOS_BUCKET",
        bucket_name: "cherry-studio",
        remote: true,
      },
    ],
    observability: {
      logs: {
        enabled: true,
        invocation_logs: true,
      },
      traces: {
        enabled: true,
      },
      issues: {
        enabled: true,
      },
    },
  },
});
