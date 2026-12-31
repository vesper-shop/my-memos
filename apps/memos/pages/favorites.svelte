<script lang="ts">
  import Favorites from "#lib/components/views/Favorites.svelte";
  import type { Props } from "./favorites.server.ts";

  let { memos, nextCursor, filters }: Props = $props();

  const selectedDate = $derived(filters.date ? new Date(`${filters.date}T00:00:00`) : undefined);
</script>

<Favorites {memos} {nextCursor} initialTags={filters.tags} {selectedDate} />
