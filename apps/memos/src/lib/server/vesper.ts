import type { AppEnv } from "#lib/server/types.ts";

const VESPER_ORIGIN = "https://noted-this.date";
const HEADERS = { "user-agent": "my-memos" };

export class VesperError extends Error {}

export async function vesperFetch(env: AppEnv, path: string, init: RequestInit = {}) {
  const response = await fetch(`${VESPER_ORIGIN}${path}`, {
    ...init,
    headers: {
      ...HEADERS,
      ...(init.body ? { "content-type": "application/json" } : {}),
      authorization: `Bearer ${env.VESPER_TOKEN}`,
    },
  });
  if (!response.ok)
    throw new VesperError(`${path}: ${response.status} ${(await response.text()).slice(0, 200)}`);
  return response;
}
