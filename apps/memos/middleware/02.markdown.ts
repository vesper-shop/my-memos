import { defineMiddleware } from "void";
import type { MiddlewarePaths } from "void/routes";
import { llmsResponse, memoMarkdownResponse } from "#lib/server/discovery/index.ts";

export const paths = ["/", "/memo/[id]"] satisfies MiddlewarePaths;

export default defineMiddleware(async (c, next) => {
  const id = c.req.path.replace(/^\/memo\//, "");
  const { search } = new URL(c.req.url);
  if (c.req.method !== "GET" || id.endsWith(".md") || (id === "/" && search !== "")) return next();

  const accept = c.req.header("accept");
  if (accept && accept.includes("text/markdown")) {
    const markdown = id === "/" ? await llmsResponse() : await memoMarkdownResponse(id);
    markdown.headers.set("Content-Type", "text/markdown; charset=utf-8");
    markdown.headers.set("Vary", "Accept");
    return markdown;
  }
  await next();
  c.header("Vary", "Accept", { append: true });
});
