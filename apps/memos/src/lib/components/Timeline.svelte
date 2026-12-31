<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Memo } from "#lib/types.ts";

  interface Props {
    days: { date: string; heading: string; subheading: string; isToday: boolean; memos: Memo[] }[];
    children: Snippet<[Memo]>;
  }

  let { days, children }: Props = $props();
</script>

<div class="timeline">
  <div class="timeline-rail"></div>
  {#each days as day (day.date)}
    <div class="timeline-day">
      <div class={["timeline-dot", { today: day.isToday }]}></div>
      <h2 class="font-serif text-[1.0625rem] font-semibold">{day.heading}</h2>
      <span class="font-mono text-[11px] tracking-[0.08em] uppercase text-muted-foreground">
        {day.subheading}
      </span>
    </div>
    {#each day.memos as memo (memo.id)}
      <div class="timeline-entry">
        <div class="timeline-bullet"></div>
        <div class="min-w-0">{@render children(memo)}</div>
      </div>
    {/each}
  {/each}
</div>

<style>
  .timeline {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }
  .timeline-rail {
    position: absolute;
    top: 1.5rem;
    bottom: 0.5rem;
    left: 6.5px;
    width: 1px;
    background: var(--color-border);
  }
  .timeline-day {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    padding: 1rem 0 0.5rem;
  }
  .timeline-dot {
    position: relative;
    align-self: center;
    width: 0.875rem;
    height: 0.875rem;
    margin-right: 0.5rem;
    border: 1.5px solid var(--color-accent);
    border-radius: var(--radius-full);
    background: var(--color-background);
  }
  .timeline-dot.today {
    background: var(--color-accent);
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-accent) 15%, transparent);
  }
  .timeline-entry {
    display: grid;
    grid-template-columns: 0.875rem minmax(0, 1fr);
    gap: 1.25rem;
  }
  .timeline-bullet {
    position: relative;
    width: 7px;
    height: 7px;
    margin: 1.375rem auto 0;
    border-radius: var(--radius-full);
    background: color-mix(in srgb, var(--color-muted-foreground) 60%, var(--color-background));
  }
  @media (width < 40rem) {
    .timeline {
      gap: 0.25rem;
    }
    .timeline-rail,
    .timeline-dot,
    .timeline-bullet {
      display: none;
    }
    .timeline-day {
      padding: 1.25rem 0.25rem 0.25rem;
    }
    .timeline-rail + .timeline-day {
      padding-top: 0;
    }
    .timeline-entry {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
