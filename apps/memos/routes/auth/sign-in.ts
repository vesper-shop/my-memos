import { defineHandler } from "void";
import { env } from "cloudflare:workers";
import { authorize } from "#lib/server/account.ts";

export const GET = defineHandler(async (c) => {
  const url = new URL(c.req.url);
  const next = url.searchParams.get("next");
  const target = await authorize(
    env,
    new URL("/auth/callback", url).toString(),
    next && next.startsWith("/") && !next.startsWith("//") ? next : "/",
  );
  return new Response(null, { status: 302, headers: { location: target } });
});
