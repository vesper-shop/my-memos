<script lang="ts">
  import type { Snippet } from "svelte";
  import "../src/app.css";
  import { Button } from "@ui-sdk/svelte/button";
  import { CircleCheck, CircleX, X } from "@lucide/svelte";
  import {
    Toast,
    ToastClose,
    ToastDescription,
    ToastRegion,
    ToastTitle,
  } from "@ui-sdk/svelte/toast";

  let { children }: { children: Snippet } = $props();
</script>

{@render children()}

<ToastRegion>
  {#snippet children(item)}
    <Toast>
      {#if item.type === "error"}
        <CircleX size={16} class="text-error" />
      {:else}
        <CircleCheck size={16} class="text-success" />
      {/if}
      <div data-slot="toast-body">
        <ToastTitle />
        <ToastDescription />
      </div>
      <ToastClose>
        {#snippet render({ props })}
          <Button
            {...props}
            data-variant="ghost"
            data-size="icon-sm"
            aria-label="Close notification"
          >
            <X size={14} />
          </Button>
        {/snippet}
      </ToastClose>
    </Toast>
  {/snippet}
</ToastRegion>
