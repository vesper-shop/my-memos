import { defineHandler } from "void";
import { env } from "cloudflare:workers";
import { deleteCookie, getCookie } from "hono/cookie";
import { endSession, SESSION_COOKIE } from "#lib/server/account.ts";

export const POST = defineHandler(async (c) => {
  const session = getCookie(c, SESSION_COOKIE);
  if (session) await endSession(env, session);
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ signedOut: true });
});
