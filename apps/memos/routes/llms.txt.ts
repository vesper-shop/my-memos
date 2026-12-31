import { defineHandler } from "void";
import { llmsResponse } from "#lib/server/discovery/index.ts";

export const GET = defineHandler(() => llmsResponse());
