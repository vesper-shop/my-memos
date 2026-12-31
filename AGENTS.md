# AGENTS

This file is the entrypoint for agents and maintainers working in this repository.

## Project Summary

`my-memos` is a `pnpm` workspace centered on a Svelte memo application built with Void Pages (`@void/svelte`) and deployed to Cloudflare Workers. The main app lives in [apps/memos](apps/memos). Components behave through `@ui-sdk/svelte` and look through the styles of [`@my-design/ui`](https://design.kawa.ee/components/).

## Read These First

- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Deployment guide: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- Design system and tokens: [docs/DESIGN.md](docs/DESIGN.md)
- Code style guide: [docs/STYLEGUIDE.md](docs/STYLEGUIDE.md)

## Working Expectations

- Prefer root-level commands from [package.json](package.json).
- Run `pnpm` commands that touch the registry or run project checks outside the sandbox with approval to avoid sandbox-related hangs and timeouts.
- Keep Cloudflare binding changes synchronized across [apps/memos/void.config.ts](apps/memos/void.config.ts), [apps/memos/src/app.d.ts](apps/memos/src/app.d.ts), and the docs above.
- Memos live in Vesper; read and write them through `lib/server/memos`. `R2` holds only Agent files and `KV` the owner profile, sessions and caches. Identity comes from my-auth (`lib/server/account.ts`), never from Vesper.
- Build UI from `@ui-sdk/svelte` parts and import the matching `@my-design/ui/<component>.css` in `app.css`. Change a shared look in the my-design repository, not here.
- Do not add unit tests after the code is written. Prefer end-to-end tests of whole features that leave a repeatable result. To test a part alone, first list how it can fail, then write the code.
- Before adding complexity for a speculative or very unlikely race or security edge case, explain the concrete failure, its likelihood and the cost, and get agreement.
- Put a rule in types, lint or a test when it can be checked there. Keep prose for judgment calls, and delete text that restates code.
- Do not overwrite or revert unrelated local changes unless explicitly asked.

## Change Checklist

Before finishing a non-trivial change:

1. Run `pnpm check`.
2. If deployment/runtime behavior changed, update [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
3. If directory responsibilities, data flow, or bindings changed, update [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
4. If theme tokens or visual primitives changed, update [docs/DESIGN.md](docs/DESIGN.md).
