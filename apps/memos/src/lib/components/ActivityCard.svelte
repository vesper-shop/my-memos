<script lang="ts">
  import { format } from "date-fns";

  interface Props {
    activity: string[];
    tagCount: number;
  }

  let { activity, tagCount }: Props = $props();

  const WEEKS = 14;
  const WEEKDAYS = ["Mon", "", "Wed", "", "Fri", "", ""];

  const written = $derived(
    Map.groupBy(activity, (createdAt) => format(new Date(createdAt), "yyyy-MM-dd")),
  );
  const highest = $derived(Math.max(1, ...[...written.values()].map((items) => items.length)));
  const days = $derived.by(() => {
    const now = new Date();
    const past = (WEEKS - 1) * 7 + ((now.getDay() + 6) % 7);
    return Array.from({ length: past + 1 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - past + index);
      const items = written.get(format(date, "yyyy-MM-dd"));
      return { label: format(date, "EEEE, MMM d"), count: items ? items.length : 0 };
    });
  });
  const stats = $derived([
    { label: "entries", value: activity.length },
    { label: "tags in use", value: tagCount },
    { label: "days written", value: written.size },
  ]);
</script>

<div class="border border-border rounded-lg p-4">
  <p class="font-mono text-[10px] tracking-widest uppercase text-muted-foreground mb-2">
    last {WEEKS} weeks
  </p>
  <div data-slot="heatmap" role="img" aria-label="{activity.length} entries on {written.size} days">
    {#each WEEKDAYS as weekday, index (index)}
      <span class="pr-1.5 font-mono text-[9px] leading-3 text-muted-foreground">{weekday}</span>
    {/each}
    {#each days as { label, count } (label)}
      <span
        data-slot="heatmap-day"
        data-level={Math.ceil((count / highest) * 4)}
        title="{label}: {count}"
      ></span>
    {/each}
  </div>
  <dl class="mt-3.5 space-y-1.5 text-xs">
    {#each stats as { label, value } (label)}
      <div class="flex items-baseline justify-between">
        <dt class="text-muted-foreground">{label}</dt>
        <dd class="font-mono">{value}</dd>
      </div>
    {/each}
  </dl>
</div>
