<script lang="ts">
  import Masthead from "#lib/components/layout/Masthead.svelte";
  import MarkdownContent from "#lib/components/MarkdownContent.svelte";
  import { Link } from "@void/svelte";
  import type { Props } from "./[id].server.ts";

  let { memo }: Props = $props();
</script>

<svelte:head>
  {#if memo.visibility === "public" && !memo.archived}
    {#each memo.tags as tag (tag)}
      <meta property="article:tag" content={tag} />
    {/each}
  {/if}
</svelte:head>

<div class="min-h-screen bg-background text-foreground font-sans">
  <div class="max-w-280 mx-auto px-4 sm:px-8 pb-24 pt-7">
    <Masthead />

    <main class="max-w-180 mx-auto pt-4">
      <article>
        <time datetime={memo.createdAt} class="font-mono text-xs text-muted-foreground">
          {memo.createdAt.slice(0, 10)}
        </time>
        <MarkdownContent content={memo.content} stripTags class="mt-3 leading-relaxed" />
        {#if memo.tags.length > 0}
          <ul class="flex flex-wrap gap-1.5 mt-4" aria-label="Tags">
            {#each memo.tags as tag (tag)}
              <li>
                <Link
                  href={`/?tags=${encodeURIComponent(tag)}`}
                  class="inline-flex items-center gap-0.5 px-2 py-px rounded-full text-xs border border-accent/25 text-accent hover:bg-accent/8 transition-colors"
                >
                  <span class="opacity-90">#</span>{tag}
                </Link>
              </li>
            {/each}
          </ul>
        {/if}
      </article>
      <Link
        href={memo.archived ? "/" : `/#memo-${memo.id}`}
        class="inline-block mt-10 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        ← My Memos
      </Link>
    </main>
  </div>
</div>
