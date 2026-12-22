import { env } from "cloudflare:workers";
import type { Handle } from "@sveltejs/kit/hooks";

import { isSession, loadProfile, SESSION_COOKIE } from "#lib/server/account.ts";

export const handle: Handle = async ({ event, resolve }) => {
  if (event.url.pathname === "/favicon.ico") {
    return Response.redirect(new URL("/favicon.png", event.url), 301);
  }
  const negotiable =
    event.request.method === "GET" &&
    ((event.route.id === "/" && event.url.search === "") || event.route.id === "/memo/[id]");
  const accept = event.request.headers.get("accept");
  if (negotiable && accept !== null && accept.includes("text/markdown")) {
    const source = await event.fetch(
      event.route.id === "/" ? "/llms.txt" : `${event.url.pathname}.md`,
    );
    const markdown = new Response(source.body, source);
    markdown.headers.set("Content-Type", "text/markdown; charset=utf-8");
    markdown.headers.set("Vary", "Accept");
    return markdown;
  }
  const active = await isSession(env, event.cookies.get(SESSION_COOKIE));
  event.locals.user = active ? await loadProfile(env) : null;
  const response = await resolve(event);
  if (negotiable) response.headers.append("Vary", "Accept");
  return response;
};
