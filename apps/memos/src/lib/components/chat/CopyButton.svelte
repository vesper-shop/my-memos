<script lang="ts">
  import { Button } from "@ui-sdk/svelte/button";
  import { Check, Copy } from "@lucide/svelte";

  interface Props {
    text: string;
  }

  let { text }: Props = $props();
  let copied = $state(false);

  $effect(() => {
    if (!copied) return;
    const timer = setTimeout(() => (copied = false), 2000);
    return () => clearTimeout(timer);
  });

  async function copy() {
    await navigator.clipboard.writeText(text);
    copied = true;
  }
</script>

<Button
  data-variant="ghost"
  data-size="icon-sm"
  class="text-muted-foreground"
  aria-label={copied ? "Copied" : "Copy message"}
  onclick={copy}
>
  {#if copied}<Check size={14} />{:else}<Copy size={14} />{/if}
</Button>
