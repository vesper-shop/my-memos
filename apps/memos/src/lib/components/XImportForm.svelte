<script lang="ts">
  import { useRouter } from "@void/svelte";
  import { Button } from "@ui-sdk/svelte/button";
  import { Globe, Lock } from "@lucide/svelte";
  import { apiImportXPost } from "#lib/services/memos.ts";
  import { toast } from "@ui-sdk/svelte/toast";
  import type { MemoVisibility } from "#lib/types.ts";

  const router = useRouter();

  let url = $state("");
  let visibility = $state<MemoVisibility>("private");
  let importing = $state(false);
  let error = $state("");

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!url.trim() || importing) return;

    importing = true;
    error = "";
    apiImportXPost(url, visibility)
      .then(
        async (result) => {
          if (!result.success) {
            error = result.error;
            return;
          }

          await router.refresh();
          url = "";
          toast.success("X post imported to favorites");
        },
        () => {
          error = "Could not reach the X import service.";
        },
      )
      .finally(() => {
        importing = false;
      });
  }
</script>

<form class="mb-8" onsubmit={submit}>
  <div class="flex gap-2">
    <input
      bind:value={url}
      type="url"
      inputmode="url"
      autocomplete="off"
      placeholder="Paste an X post URL..."
      aria-label="X post URL"
      class="min-w-0 flex-1 h-9 px-3 rounded border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent transition-colors"
    />
    <Button
      type="button"
      data-variant="ghost"
      data-size="sm"
      class="font-normal text-muted-foreground"
      onclick={() => (visibility = visibility === "private" ? "public" : "private")}
      aria-label="Import visibility: {visibility}"
      title="Import as {visibility}"
    >
      {#if visibility === "private"}<Lock size={12} />{:else}<Globe size={12} />{/if}
      <span class="hidden sm:inline">{visibility === "private" ? "Private" : "Public"}</span>
    </Button>
    <Button type="submit" data-variant="outline" data-size="sm" disabled={!url.trim() || importing}>
      {importing ? "Importing..." : "Import"}
    </Button>
  </div>
  {#if error}
    <p class="mt-2 text-xs text-error">{error}</p>
  {/if}
</form>
