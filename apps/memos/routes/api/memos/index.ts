import { defineHandler } from "void";
import { env } from "cloudflare:workers";
import { isOwnerRequest } from "#lib/server/oauth.ts";
import {
  createMemo,
  isValidMemoCursor,
  listMemos,
  memoDateSchema,
  memoSearchSchema,
} from "#lib/server/memos/index.ts";
import { z } from "zod";

const createMemoSchema = z.object({
  content: z.string().trim().min(1),
  visibility: z.enum(["public", "private"]).default("private"),
  tags: z.array(z.string()).default([]),
  favorite: z.boolean().default(false),
});

const listQuerySchema = z.object({
  cursor: z.string().nullable().default(null),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: memoSearchSchema.nullable().default(null),
  date: memoDateSchema.nullable().default(null),
  tags: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  publicOnly: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  archivedOnly: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  favoritesOnly: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  sortByUpdated: z
    .string()
    .optional()
    .transform((v) => v === "true"),
});

export const GET = defineHandler(async (c) => {
  const request = c.req.raw;
  const queryParams = listQuerySchema.safeParse(c.req.query());
  if (!queryParams.success) {
    return Response.json({ error: "Invalid query parameters." }, { status: 400 });
  }

  const {
    cursor,
    limit,
    search,
    date,
    tags,
    publicOnly,
    archivedOnly,
    favoritesOnly,
    sortByUpdated,
  } = queryParams.data;
  const owner = await isOwnerRequest(request, c.get("shared").user);
  if (!owner && (request.headers.has("authorization") || archivedOnly || favoritesOnly)) {
    return Response.json(
      { error: "Unauthorized." },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }
  if (cursor && !isValidMemoCursor(cursor)) {
    return Response.json({ error: "Invalid cursor." }, { status: 400 });
  }

  const effectivePublic = publicOnly || !owner;
  const memoPage = await listMemos(env, {
    cursor,
    limit,
    search,
    date,
    tags,
    publicOnly: effectivePublic,
    archivedOnly,
    favoritesOnly,
    sortByUpdated,
  });

  return Response.json(memoPage, { headers: { "Access-Control-Allow-Origin": "*" } });
});

export const POST = defineHandler(async (c) => {
  if (!(await isOwnerRequest(c.req.raw, c.get("shared").user))) {
    return Response.json(
      { error: "Unauthorized." },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }

  const result = createMemoSchema.safeParse(await c.req.json());

  if (!result.success) {
    const fields = new Set(result.error.issues.map((issue) => issue.path[0]));

    if (fields.has("content")) {
      return Response.json({ error: "Memo content is required." }, { status: 400 });
    }

    if (fields.has("visibility")) {
      return Response.json({ error: "Memo visibility is invalid." }, { status: 400 });
    }

    return Response.json({ error: "Memo tags are invalid." }, { status: 400 });
  }

  const memo = await createMemo(env, result.data);

  return Response.json({ memo }, { status: 201 });
});
