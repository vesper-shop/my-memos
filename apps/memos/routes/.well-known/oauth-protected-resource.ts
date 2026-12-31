import { defineHandler } from "void";
import { PROTECTED_RESOURCE_METADATA } from "#lib/server/oauth.ts";

export const GET = defineHandler(() =>
  Response.json(PROTECTED_RESOURCE_METADATA, {
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" },
  }),
);
