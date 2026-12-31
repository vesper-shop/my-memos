import { csrf } from "hono/csrf";
import { defineMiddleware } from "void";
import type { MiddlewarePaths } from "void/routes";

export const paths = ["/api/**", "/auth/**"] satisfies MiddlewarePaths;

const check = csrf();

export default defineMiddleware((c, next) =>
  c.req.header("authorization") ? next() : check(c, next),
);
