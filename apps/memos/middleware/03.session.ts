import { env } from "cloudflare:workers";
import { getCookie } from "hono/cookie";
import { defineMiddleware } from "void";
import type { MiddlewarePaths } from "void/routes";
import { isSession, loadProfile, SESSION_COOKIE } from "#lib/server/account.ts";

export const paths = [
  "/",
  "/archive",
  "/favorites",
  "/chat",
  "/memo/**",
  "/api/**",
] satisfies MiddlewarePaths;

export default defineMiddleware(async (c, next) => {
  const active = await isSession(env, getCookie(c, SESSION_COOKIE));
  c.set("shared", { user: active ? await loadProfile(env) : null });
  await next();
});
