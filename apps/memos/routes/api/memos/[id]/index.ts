import { defineHandler } from "void";
import { env } from "cloudflare:workers";
import { isOwnerRequest } from "#lib/server/oauth.ts";
import { deleteMemo, getMemo, MemoError, memoParams, updateMemo } from "#lib/server/memos/index.ts";
import { z } from "zod";
import type { UpdateMemoInput } from "#lib/server/memos/types.ts";

const updateMemoSchema = z.object({
  content: z.string().trim().min(1).nullable().default(null),
  visibility: z.enum(["public", "private"]).nullable().default(null),
  tags: z.array(z.string()).nullable().default(null),
  pinned: z.boolean().nullable().default(null),
  favorite: z.boolean().nullable().default(null),
  archived: z.boolean().nullable().default(null),
});

export const GET = defineHandler.withValidator({ params: memoParams })(async (c, { params }) => {
  if (!(await isOwnerRequest(c.req.raw, c.get("shared").user))) {
    return Response.json(
      { error: "Unauthorized." },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }

  const memo = await getMemo(env, params.id);
  return memo
    ? Response.json({ memo })
    : Response.json({ error: "Memo not found." }, { status: 404 });
});

export const PATCH = defineHandler.withValidator({ params: memoParams })(async (c, { params }) => {
  if (!(await isOwnerRequest(c.req.raw, c.get("shared").user))) {
    return Response.json(
      { error: "Unauthorized." },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }

  const { id } = params;

  const result = updateMemoSchema.safeParse(await c.req.json());

  if (!result.success) {
    const fields = new Set(result.error.issues.map((issue) => issue.path[0]));

    if (fields.has("content")) {
      return Response.json({ error: "Memo content cannot be empty." }, { status: 400 });
    }

    if (fields.has("visibility")) {
      return Response.json({ error: "Memo visibility is invalid." }, { status: 400 });
    }

    if (fields.has("tags")) {
      return Response.json({ error: "Memo tags are invalid." }, { status: 400 });
    }

    return Response.json({ error: "Memo update payload is invalid." }, { status: 400 });
  }

  const input: UpdateMemoInput = result.data;

  try {
    const memo = await updateMemo(env, id, input);
    return Response.json({ memo });
  } catch (error) {
    if (!(error instanceof MemoError)) throw error;
    return Response.json({ error: error.message }, { status: 404 });
  }
});

export const DELETE = defineHandler.withValidator({ params: memoParams })(async (c, { params }) => {
  if (!(await isOwnerRequest(c.req.raw, c.get("shared").user))) {
    return Response.json(
      { error: "Unauthorized." },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }

  const { id } = params;

  try {
    await deleteMemo(env, id);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (!(error instanceof MemoError)) throw error;
    return Response.json({ error: error.message }, { status: 404 });
  }
});
