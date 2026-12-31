<script lang="ts">
  import { format, isSameDay, isToday, isYesterday } from "date-fns";
  import { useRouter, useShared } from "@void/svelte";
  import { untrack, onMount, tick } from "svelte";
  import { Button } from "@ui-sdk/svelte/button";
  import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/svelte/collapsible";
  import {
    Globe,
    Lock,
    Pencil,
    Trash2,
    Check,
    X,
    Star,
    Heart,
    Archive,
    Search,
    Clock3,
    ChevronRight,
    Share2,
  } from "@lucide/svelte";
  import type { Memo, MemoStats, MemoVisibility, TagCount } from "#lib/types.ts";
  import {
    createDeleteActions,
    createEditActions,
    createMemoChanges,
  } from "#lib/state/memo-actions.svelte.ts";
  import { apiCreateMemo, apiListMemos } from "#lib/services/memos.ts";
  import { toast } from "@ui-sdk/svelte/toast";
  import { updateQuery } from "#lib/utils/index.ts";
  import MarkdownContent from "#lib/components/MarkdownContent.svelte";
  import MarkdownEditor from "#lib/components/MarkdownEditor.svelte";
  import ActivityCard from "#lib/components/ActivityCard.svelte";
  import DeleteDialog from "#lib/components/DeleteDialog.svelte";
  import Timeline from "#lib/components/Timeline.svelte";
  import Masthead from "#lib/components/layout/Masthead.svelte";

  interface Props {
    memos: Memo[];
    nextCursor: string | null;
    activity: string[];
    memoStats: MemoStats;
    tags: TagCount[];
    initialSearch: string;
    initialTags: string[];
    viewAsPublic: boolean;
    sortByUpdated: boolean;
    selectedDate: Date | undefined;
  }

  const QUOTES = [
    { text: "Beauty that accumulates through repetition, not through display.", author: "蘇芳色" },
    { text: "The surface of things is where meaning hides.", author: "物の哀れ" },
    { text: "A note kept is a thought that survived the morning.", author: "私のノート" },
  ];

  let {
    memos: initialMemos,
    nextCursor: initialCursor,
    activity,
    memoStats,
    tags,
    initialSearch,
    initialTags,
    viewAsPublic,
    sortByUpdated,
    selectedDate,
  }: Props = $props();

  let content = $state("");
  let visibility = $state<MemoVisibility>("private");
  let isSaving = $state(false);
  let composerOpen = $state(false);
  let pinnedOpen = $state(false);
  let error = $state("");
  let search = $state<string | undefined>();

  let allMemos = $state(untrack(() => initialMemos));
  let cursor = $state(untrack(() => initialCursor));
  let loadingMore = $state(false);
  let sentinelEl = $state<HTMLDivElement | null>(null);
  let loadRequestSeq = 0;

  const router = useRouter();
  const shared = useShared();
  const del = createDeleteActions();
  const edit = createEditActions();
  const changes = createMemoChanges();

  const tagNames = $derived(tags.map((t) => t.name));

  const visLabel = $derived(visibility === "public" ? "Public" : "Private");
  const activeSearch = $derived(search ?? initialSearch);
  const hasSearch = $derived(Boolean(activeSearch.trim()));
  const showCardResults = $derived(hasSearch || sortByUpdated);
  const memos = $derived(allMemos);
  const filtered = $derived(
    memos.filter((m) => {
      if (selectedDate && !isSameDay(new Date(m.updatedAt), selectedDate)) return false;
      if (initialTags.length > 0 && !initialTags.some((t) => m.tags.includes(t))) return false;
      if (!activeSearch) return true;
      return (
        m.content.toLowerCase().includes(activeSearch.toLowerCase()) ||
        m.tags.some((t) => t.includes(activeSearch.toLowerCase()))
      );
    }),
  );
  const pinnedFiltered = $derived(filtered.filter((m) => m.pinned));
  const unpinnedFiltered = $derived(filtered.filter((m) => !m.pinned));
  const grouped = $derived(groupByDay(unpinnedFiltered));
  const quote = $derived(QUOTES[new Date().getDate() % QUOTES.length]);

  $effect(() => {
    search = initialSearch;
  });

  // Reset accumulated memos when initial data changes (e.g. filter applied)
  $effect(() => {
    allMemos = initialMemos;
    cursor = initialCursor;
    loadingMore = false;
    loadRequestSeq += 1;
  });

  function loadMore(): Promise<boolean> {
    if (!cursor || loadingMore) return Promise.resolve(false);
    loadingMore = true;
    const requestSeq = loadRequestSeq;
    const queryParams = new URLSearchParams({ cursor, limit: "25" });
    if (initialSearch) queryParams.set("search", initialSearch);
    if (selectedDate) queryParams.set("date", format(selectedDate, "yyyy-MM-dd"));
    if (initialTags.length > 0) queryParams.set("tags", initialTags.join(","));
    if (viewAsPublic) queryParams.set("publicOnly", "true");
    if (sortByUpdated) queryParams.set("sortByUpdated", "true");

    return apiListMemos(`/api/memos?${queryParams.toString()}`)
      .then((pageData) => {
        if (requestSeq !== loadRequestSeq) return false;
        allMemos = [...allMemos, ...pageData.memos];
        cursor = pageData.nextCursor;
        return pageData.memos.length > 0;
      })
      .catch(() => {
        if (requestSeq !== loadRequestSeq) return false;
        toast.error("Failed to load more memos");
        return false;
      })
      .finally(() => {
        if (requestSeq === loadRequestSeq) loadingMore = false;
      });
  }

  function centerMemo(el: HTMLElement, behavior: ScrollBehavior) {
    const rect = el.getBoundingClientRect();
    const maxTop = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const target = Math.min(
      maxTop,
      Math.max(0, rect.top + window.scrollY - (window.innerHeight - rect.height) / 2),
    );
    window.scrollTo({ top: target, behavior });
  }

  async function focusMemo(memoId: string, cancelled: () => boolean): Promise<boolean> {
    const el = document.getElementById(`memo-${memoId}`);
    if (!el) return false;

    for (let i = 0; i < 10 && cursor && !cancelled(); i++) {
      const rect = el.getBoundingClientRect();
      const desiredTop = rect.top + window.scrollY - (window.innerHeight - rect.height) / 2;
      const maxTop = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (desiredTop <= maxTop + 1) break;
      await loadMore();
      await tick();
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    if (cancelled()) return true;

    centerMemo(el, "auto");
    const settle = () => centerMemo(el, "auto");
    if ("onscrollend" in window) {
      window.addEventListener("scrollend", settle, { once: true });
    } else {
      setTimeout(settle, 500);
    }
    el.classList.add("memo-highlight");
    setTimeout(() => el.classList.remove("memo-highlight"), 2500);
    return true;
  }

  // Infinite scroll: observe sentinel to load more
  $effect(() => {
    if (!sentinelEl || !cursor) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && cursor && !loadingMore) loadMore();
      },
      { rootMargin: "200px" },
    );

    observer.observe(sentinelEl);
    return () => observer.disconnect();
  });

  function groupByDay(items: Memo[]) {
    return [...Map.groupBy(items, (memo) => format(new Date(memo.createdAt), "yyyy-MM-dd"))]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, dayMemos]) => {
        const day = new Date(`${date}T00:00:00`);
        return {
          date,
          heading: dayHeading(day),
          subheading: format(day, "MMM d"),
          isToday: isToday(day),
          memos: dayMemos,
        };
      });
  }

  function dayHeading(day: Date) {
    if (isToday(day)) return "today";
    if (isYesterday(day)) return "yesterday";
    return format(day, "EEEE").toLowerCase();
  }

  function timeOnly(iso: string) {
    return new Date(iso).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }

  function toggleTag(tag: string) {
    const next = initialTags.includes(tag)
      ? initialTags.filter((t) => t !== tag)
      : [...initialTags, tag];
    updateQuery(router, { tags: next });
  }

  function syncSearch(value: string) {
    search = value;
    updateQuery(router, { search: value.trim() || null });
  }

  function clearSearch() {
    search = "";
    updateQuery(router, { search: null });
  }

  function saveMemo() {
    if (!content.trim() || isSaving) return;
    isSaving = true;
    error = "";
    apiCreateMemo(content, visibility)
      .then(() => router.refresh())
      .then(() => {
        content = "";
        composerOpen = false;
        toast.success(visibility === "public" ? "Memo published" : "Memo saved");
      })
      .catch((reason: Error) => {
        error = reason.message;
      })
      .finally(() => {
        isSaving = false;
      });
  }

  onMount(() => {
    const hash = window.location.hash;
    if (!hash || !hash.startsWith("#memo-")) return;
    const memoId = hash.replace("#memo-", "");

    let cancelled = false;
    const isCancelled = () => cancelled;
    (async () => {
      for (let i = 0; i < 60 && !cancelled; i++) {
        if (await focusMemo(memoId, isCancelled)) return;
        if (!cursor) break;
        await loadMore();
        await tick();
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        await tick();
      }
      if (!cancelled) toast.error("Shared memo could not be found");
    })();

    return () => {
      cancelled = true;
    };
  });
</script>

<div class="min-h-screen bg-background text-foreground font-sans">
  <div class="max-w-280 mx-auto px-4 sm:px-8 pb-24 pt-7">
    <Masthead {memoStats} {tags} {viewAsPublic} />

    <!-- TAG STRIP -->
    <div class="flex gap-1.5 overflow-x-auto pb-3.5 mb-4 border-b border-border scrollbar-none">
      <span
        class="font-mono text-[10px] tracking-[0.12em] uppercase text-muted-foreground px-1 py-1 self-center shrink-0"
      >
        tags
      </span>
      {#each tags as { name, count } (name)}
        <button
          type="button"
          onclick={() => toggleTag(name)}
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full shrink-0 text-xs
            border transition-colors
            {initialTags.includes(name)
            ? 'border-accent/50 bg-accent/10 text-accent'
            : 'border-accent/25 text-accent hover:bg-accent/8'}"
        >
          <span class="opacity-90">#</span>{name}
          <span class="opacity-90 font-mono text-[10px]">{count}</span>
        </button>
      {/each}
    </div>

    <div class="relative lg:hidden mb-4">
      <Search
        size={14}
        class="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
      />
      <input
        placeholder="Search memos..."
        value={activeSearch}
        oninput={(e) => syncSearch(e.currentTarget.value)}
        class="w-full h-9 pl-9 pr-17 rounded border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent transition-colors"
      />
      {#if hasSearch}
        <button
          type="button"
          onclick={clearSearch}
          class="absolute right-8.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Clear search"
          title="Clear search"
        >
          <X size={13} />
        </button>
      {/if}
      <button
        type="button"
        onclick={() => updateQuery(router, { sort: sortByUpdated ? null : "updated" })}
        class="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded transition-colors {sortByUpdated
          ? 'bg-accent/10 text-accent hover:bg-accent/10'
          : 'text-muted-foreground hover:text-foreground hover:bg-muted'}"
        aria-pressed={sortByUpdated}
        aria-label={sortByUpdated ? "Sort by created time" : "Sort by updated time"}
        title={sortByUpdated ? "Sort by created time" : "Sort by updated time"}
      >
        <Clock3 size={13} />
      </button>
    </div>

    <!-- JOURNAL + RAIL -->
    <main class="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div class="min-w-0">
        {#if composerOpen}
          <div class="mb-4">
            <div class="border border-border rounded-lg overflow-hidden">
              <MarkdownEditor
                bind:value={content}
                tags={tagNames}
                onsubmit={saveMemo}
                placeholder="A line for the notebook..."
                class="min-h-15"
              />
              <div class="flex items-center gap-2 px-3 py-2.5 border-t border-border">
                <Button
                  data-variant="outline"
                  data-size="sm"
                  onclick={() => (visibility = visibility === "public" ? "private" : "public")}
                  class="font-normal text-muted-foreground"
                >
                  {#if visibility === "public"}<Globe size={11} />{:else}<Lock size={11} />{/if}
                  {visLabel}
                </Button>
                <span class="flex-1"></span>
                <span class="text-xs text-muted-foreground opacity-50 hidden sm:inline">
                  Cmd+Enter
                </span>
                <Button
                  data-variant="ghost"
                  data-size="sm"
                  class="text-muted-foreground"
                  onclick={() => {
                    composerOpen = false;
                    content = "";
                  }}
                >
                  <X size={12} />
                </Button>
                <Button
                  data-variant="default"
                  data-size="sm"
                  disabled={!content.trim() || isSaving}
                  onclick={saveMemo}
                >
                  {isSaving ? "Saving..." : "Save"}
                </Button>
              </div>
            </div>
          </div>
        {:else}
          <button
            type="button"
            onclick={() => (composerOpen = true)}
            class="w-full text-left px-4 py-3 rounded border border-dashed border-border text-muted-foreground font-serif text-sm italic hover:border-accent/40 hover:bg-muted transition-colors mb-4"
          >
            <span class="text-accent mr-1.5"><Pencil size={11} class="inline -mt-0.5" /></span>
            A line for the notebook -- click to write...
          </button>
        {/if}

        {#if error}
          <div data-slot="alert" data-tone="error" role="alert" class="mb-4 text-error">
            <p class="flex-1">{error}</p>
            <button type="button" onclick={() => (error = "")} aria-label="Dismiss">
              <X size={13} />
            </button>
          </div>
        {/if}

        {#snippet renderMemo(memo: Memo)}
          {const isEditing = $derived(edit.editingId === memo.id)}
          <div>
            <p class="font-mono text-[11px] text-muted-foreground tracking-wide mb-1">
              {timeOnly(sortByUpdated ? memo.updatedAt : memo.createdAt)} · {memo.visibility}
            </p>

            <div
              id="memo-{memo.id}"
              data-memo-id={memo.id}
              class="group px-3.5 py-3 rounded-md transition-colors hover:bg-muted border border-transparent hover:border-border"
            >
              {#if memo.pinned && !isEditing}
                <span
                  class="inline-flex items-center gap-1 mb-1.5 font-mono text-[10px] uppercase tracking-widest text-accent px-1.5 py-px rounded border border-accent/30"
                >
                  <Star size={8} fill="currentColor" />pinned
                </span>
              {/if}

              {#if isEditing}
                <MarkdownEditor
                  bind:value={edit.editContent}
                  tags={tagNames}
                  onsubmit={() => edit.save(memo.id)}
                  placeholder=""
                  class="-mx-1 -my-1"
                />
              {:else}
                <MarkdownContent
                  content={memo.content}
                  stripTags
                  class="max-h-48 overflow-y-auto text-sm leading-relaxed"
                />
              {/if}

              {#if !isEditing && memo.tags.length > 0}
                <div class="flex flex-wrap gap-1.5 mt-2">
                  {#each memo.tags as tag (tag)}
                    <button
                      type="button"
                      onclick={() => toggleTag(tag)}
                      class="inline-flex items-center gap-0.5 px-2 py-px rounded-full text-xs border border-accent/25 text-accent hover:bg-accent/8 transition-colors"
                    >
                      <span class="opacity-90">#</span>{tag}
                    </button>
                  {/each}
                </div>
              {/if}

              <div
                class="mt-2.5 pt-2.5 border-t border-border overflow-x-auto memo-hover-actions transition-opacity"
              >
                <div class="flex items-center gap-1 min-w-max">
                  {#if isEditing}
                    <Button
                      data-variant="ghost"
                      data-size="sm"
                      class="font-normal text-muted-foreground"
                      onclick={edit.cancel}
                    >
                      <X size={12} />Cancel
                    </Button>
                    <Button
                      data-variant="outline"
                      data-size="sm"
                      class="font-normal text-muted-foreground"
                      onclick={() =>
                        (edit.editVisibility =
                          edit.editVisibility === "public" ? "private" : "public")
                      }
                    >
                      {#if edit.editVisibility === "public"}
                        <Globe size={11} />
                      {:else}
                        <Lock size={11} />
                      {/if}
                      {edit.editVisibility === "public" ? "Public" : "Private"}
                    </Button>
                    <Button
                      data-variant="default"
                      data-size="sm"
                      class="font-normal ml-auto"
                      disabled={!edit.editContent.trim() || edit.isUpdating}
                      onclick={() => edit.save(memo.id)}
                    >
                      <Check size={12} />{edit.isUpdating ? "Saving..." : "Save"}
                    </Button>
                  {:else}
                    {#if shared.user}
                      <Button
                        data-variant="ghost"
                        data-size="sm"
                        class="font-normal {memo.pinned ? 'text-accent' : 'text-muted-foreground'}"
                        disabled={changes.isPending(memo.id, "pin")}
                        onclick={() => changes.togglePin(memo)}
                        aria-label={memo.pinned ? "Unpin memo" : "Pin memo"}
                        title={memo.pinned ? "Unpin memo" : "Pin memo"}
                      >
                        <Star size={12} fill={memo.pinned ? "currentColor" : "none"} />
                        <span class="hidden sm:inline">{memo.pinned ? "Unpin" : "Pin"}</span>
                      </Button>
                      <Button
                        data-variant="ghost"
                        data-size="sm"
                        class="font-normal {memo.favorite
                          ? 'text-accent'
                          : 'text-muted-foreground'}"
                        disabled={changes.isPending(memo.id, "favorite")}
                        onclick={() => changes.toggleFavorite(memo)}
                        aria-label={memo.favorite ? "Unfavorite memo" : "Favorite memo"}
                        title={memo.favorite ? "Unfavorite memo" : "Favorite memo"}
                      >
                        <Heart size={12} fill={memo.favorite ? "currentColor" : "none"} />
                        <span class="hidden sm:inline">
                          {memo.favorite ? "Unfavorite" : "Favorite"}
                        </span>
                      </Button>
                      <Button
                        data-variant="ghost"
                        data-size="sm"
                        class="font-normal text-muted-foreground"
                        onclick={() => edit.start(memo)}
                        aria-label="Edit memo"
                        title="Edit memo"
                      >
                        <Pencil size={12} /><span class="hidden sm:inline">Edit</span>
                      </Button>
                      <Button
                        data-variant="ghost"
                        data-size="sm"
                        class="font-normal text-muted-foreground"
                        disabled={changes.isPending(memo.id, "archive")}
                        onclick={() => changes.archive(memo.id)}
                        aria-label="Archive memo"
                        title="Archive memo"
                      >
                        <Archive size={12} /><span class="hidden sm:inline">
                          {changes.isPending(memo.id, "archive") ? "Archiving..." : "Archive"}
                        </span>
                      </Button>
                    {/if}
                    <Button
                      data-variant="ghost"
                      data-size="sm"
                      class="font-normal text-muted-foreground"
                      title={
                        memo.visibility === "private" ? "Only accessible to you" : "Share memo"
                      }
                      aria-label={memo.visibility === "public" ? "Share memo" : "Copy memo link"}
                      onclick={() => {
                        const url = `${window.location.origin}/memo/${memo.id}`;
                        navigator.clipboard
                          .writeText(url)
                          .then(() => {
                            toast.success("Link copied to clipboard");
                          })
                          .catch(() => {
                            toast.error("Failed to copy link");
                          });
                      }}
                    >
                      <Share2 size={12} /><span class="hidden sm:inline">
                        {memo.visibility === "public" ? "Share" : "Copy link"}
                      </span>
                    </Button>
                    {#if shared.user}
                      <Button
                        data-variant="destructive"
                        data-size="sm"
                        class="font-normal ml-auto"
                        onclick={() => del.request(memo.id)}
                        aria-label="Delete memo"
                        title="Delete memo"
                      >
                        <Trash2 size={12} /><span class="hidden sm:inline">Delete</span>
                      </Button>
                    {/if}
                  {/if}
                </div>
              </div>
            </div>
          </div>
        {/snippet}

        {#if showCardResults}
          <div class="space-y-2">
            {#each filtered as memo (memo.id)}
              {@render renderMemo(memo)}
            {/each}
          </div>
        {:else if pinnedFiltered.length > 0}
          <Collapsible bind:open={pinnedOpen} class="mb-4">
            <CollapsibleTrigger class="w-fit font-mono text-xs text-muted-foreground">
              <ChevronRight size={14} />
              <code class="text-foreground">pinned</code>
              <span class="min-w-0 truncate">
                {pinnedFiltered.length}
                {pinnedFiltered.length === 1 ? "entry" : "entries"}
              </span>
            </CollapsibleTrigger>

            <CollapsiblePanel class="px-0">
              <div class="space-y-1 pb-1">
                {#each pinnedFiltered as memo (memo.id)}
                  {@render renderMemo(memo)}
                {/each}
              </div>
            </CollapsiblePanel>
          </Collapsible>
        {/if}

        {#if !showCardResults}
          <Timeline days={grouped}>
            {#snippet children(memo: Memo)}
              {@render renderMemo(memo)}
            {/snippet}
          </Timeline>
        {/if}

        {#if filtered.length === 0 && !composerOpen}
          <p class="py-20 text-center text-sm text-muted-foreground">No memos found.</p>
        {/if}

        <!-- sentinel for infinite scroll -->
        {#if cursor}
          <div bind:this={sentinelEl} class="h-4">
            {#if loadingMore}
              <div
                class="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground"
              >
                <span
                  class="inline-block w-3 h-3 border-2 border-accent/30 border-t-accent rounded-full animate-spin"
                ></span>
                loading...
              </div>
            {/if}
          </div>
        {/if}
      </div>

      <!-- RIGHT: sticky rail (hidden on mobile) -->
      <aside class="hidden min-w-0 lg:flex sticky top-8 flex-col gap-4 self-start">
        <!-- quiet thought -->
        <div class="border border-border rounded-lg bg-muted p-4">
          <p class="font-mono text-[10px] tracking-widest uppercase text-muted-foreground mb-2">
            quiet thought
          </p>
          <p class="font-serif italic text-sm leading-relaxed text-foreground">{quote.text}</p>
          <span class="block text-xs text-muted-foreground mt-2">{quote.author}</span>
        </div>

        <ActivityCard {activity} tagCount={tags.length} />

        <!-- search -->
        <div class="border border-border rounded-lg bg-background p-4">
          <p class="font-mono text-[10px] tracking-widest uppercase text-muted-foreground mb-2">
            find
          </p>
          <div class="relative">
            <Search
              size={13}
              class="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            />
            <input
              placeholder="Search..."
              value={activeSearch}
              oninput={(e) => syncSearch(e.currentTarget.value)}
              class="w-full h-8 pl-7 pr-15 rounded border border-border bg-muted text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent focus:bg-background transition-colors"
            />
            {#if hasSearch}
              <button
                type="button"
                onclick={clearSearch}
                class="absolute right-7 top-1/2 flex h-5.5 w-5.5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Clear search"
                title="Clear search"
              >
                <X size={12} />
              </button>
            {/if}
            <button
              type="button"
              onclick={() => updateQuery(router, { sort: sortByUpdated ? null : "updated" })}
              class="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-5.5 w-5.5 items-center justify-center rounded transition-colors {sortByUpdated
                ? 'bg-accent/10 text-accent hover:bg-accent/10'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted'}"
              aria-pressed={sortByUpdated}
              aria-label={sortByUpdated ? "Sort by created time" : "Sort by updated time"}
              title={sortByUpdated ? "Sort by created time" : "Sort by updated time"}
            >
              <Clock3 size={12} />
            </button>
          </div>
        </div>
      </aside>
    </main>
  </div>
</div>

<DeleteDialog
  title="Delete this memo?"
  bind:open={del.showDeleteDialog}
  deleting={del.isDeleting}
  oncancel={del.cancel}
  onconfirm={del.confirm}
/>
