<script lang="ts">
  import Home from "#lib/components/views/Home.svelte";
  import type { Props } from "./index.server.ts";

  let { memos, nextCursor, activity, memoStats, tags, filters }: Props = $props();

  const selectedDate = $derived(filters.date ? new Date(`${filters.date}T00:00:00`) : undefined);
</script>

<Home
  {memos}
  {nextCursor}
  {activity}
  {memoStats}
  {tags}
  initialSearch={filters.search}
  initialTags={filters.tags}
  viewAsPublic={filters.viewAsPublic}
  sortByUpdated={filters.sortByUpdated}
  {selectedDate}
/>
