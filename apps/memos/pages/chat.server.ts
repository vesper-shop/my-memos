import { defineHandler, defineHead, type InferProps } from "void";
import { pageHead } from "#lib/server/head.ts";

export const loader = defineHandler((c) => {
  const { user } = c.get("shared");
  return user ? { user } : c.redirect("/");
});

export type Props = InferProps<typeof loader>;

export const head = defineHead<Props>((c) => pageHead(c.req.url));
