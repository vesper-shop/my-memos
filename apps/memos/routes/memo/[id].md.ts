import { defineHandler } from "void";
import { memoMarkdownResponse } from "#lib/server/discovery/index.ts";
import { memoParams } from "#lib/server/memos/index.ts";

export const GET = defineHandler.withValidator({ params: memoParams })((_c, { params }) =>
  memoMarkdownResponse(params.id),
);
