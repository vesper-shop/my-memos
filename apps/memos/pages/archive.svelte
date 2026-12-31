<script lang="ts">
  import Archive from "#lib/components/views/Archive.svelte";
  import type { Props } from "./archive.server.ts";

  let { memos, nextCursor, filters }: Props = $props();

  const selectedDate = $derived(filters.date ? new Date(`${filters.date}T00:00:00`) : undefined);
</script>

<Archive {memos} {nextCursor} initialTags={filters.tags} {selectedDate} />
