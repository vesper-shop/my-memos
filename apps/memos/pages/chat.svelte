<script lang="ts">
  import Chat from "#lib/components/views/Chat.svelte";
  import type { Props } from "./chat.server.ts";

  let { user }: Props = $props();
</script>

<Chat {user} />
