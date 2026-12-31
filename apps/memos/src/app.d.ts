import type { Owner } from "#lib/server/account.ts";
import type { AppEnv } from "#lib/server/types.ts";

declare module "void" {
  interface CloudContextVariables {
    shared: { user: Owner | null };
  }
}

declare global {
  namespace Cloudflare {
    interface Env extends AppEnv {}
  }
}
