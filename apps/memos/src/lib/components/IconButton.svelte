<script lang="ts">
  import type { Snippet } from "svelte";
  import { Button } from "@ui-sdk/svelte/button";
  import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/svelte/tooltip";

  interface Props {
    label: string;
    onclick: (event: MouseEvent) => void;
    children: Snippet;
  }

  let { label, onclick, children }: Props = $props();
</script>

<Tooltip>
  <TooltipTrigger>
    {#snippet render({ props })}
      <Button
        {...props}
        {onclick}
        data-variant="ghost"
        data-size="icon-sm"
        aria-label={label}
        class="text-muted-foreground hover:text-foreground"
      >
        {@render children()}
      </Button>
    {/snippet}
  </TooltipTrigger>
  <TooltipContent>{label}</TooltipContent>
</Tooltip>
