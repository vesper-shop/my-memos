<script lang="ts">
  import { onMount } from "svelte";
  import { THINKING_VERBS } from "./thinking-verbs.ts";

  let index = $state(Math.floor(Math.random() * THINKING_VERBS.length));

  onMount(() => {
    const timer = setInterval(() => {
      index = (index + 1) % THINKING_VERBS.length;
    }, 2000);
    return () => clearInterval(timer);
  });
</script>

<span class="text-[13px] text-muted-foreground" aria-label="Thinking" role="status">
  {THINKING_VERBS[index]}…
</span>
