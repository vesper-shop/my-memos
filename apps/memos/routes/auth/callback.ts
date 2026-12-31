import { defineHandler } from "void";
import { env } from "cloudflare:workers";
import { setCookie } from "hono/cookie";
import { callback, SESSION_COOKIE, SESSION_SECONDS } from "#lib/server/account.ts";

export const GET = defineHandler(async (c) => {
  const url = new URL(c.req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) {
    return Response.json(
      { error: url.searchParams.get("error") || "Missing code." },
      { status: 400 },
    );
  }
  const { session, next } = await callback(
    env,
    new URL("/auth/callback", url).toString(),
    code,
    state,
  );
  setCookie(c, SESSION_COOKIE, session, {
    path: "/",
    httpOnly: true,
    secure: url.protocol === "https:",
    sameSite: "Lax",
    maxAge: SESSION_SECONDS,
  });
  return c.redirect(new URL(next, url));
});
