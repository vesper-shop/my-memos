import { defineHandler } from "void";
import { createRobotsText, discoveryResponse, siteOrigin } from "#lib/server/discovery/index.ts";

export const GET = defineHandler(() =>
  discoveryResponse(createRobotsText(siteOrigin()), "text/plain; charset=utf-8"),
);
