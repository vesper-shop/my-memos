<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import { Button } from "@ui-sdk/svelte/button";
  import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/svelte/collapsible";
  import { Textarea } from "@ui-sdk/svelte/textarea";
  import CopyButton from "#lib/components/chat/CopyButton.svelte";
  import ThinkingIndicator from "#lib/components/chat/ThinkingIndicator.svelte";
  import UserAvatar from "#lib/components/UserAvatar.svelte";
  import MarkdownContent from "#lib/components/MarkdownContent.svelte";
  import MemoSearchResults from "#lib/components/chat/MemoSearchResults.svelte";
  import { VisualCard } from "#lib/components/visual/index.ts";
  import Masthead from "#lib/components/layout/Masthead.svelte";
  import { Chat } from "#lib/chat/chat.svelte.ts";
  import type { Owner } from "#lib/server/account.ts";

  const VISUAL_TOOLS = new Set(["render_chart", "render_svg", "render_mermaid", "render_widget"]);

  interface Props {
    user: Owner;
  }

  let { user }: Props = $props();

  const chat = new Chat();
  const isStreaming = $derived(chat.status === "submitted" || chat.status === "streaming");

  let draft = $state("");
  const canSend = $derived(Boolean(draft.trim()) && !isStreaming);

  async function send() {
    if (!canSend) return;
    const text = draft.trim();
    draft = "";
    await chat.sendMessage(text);
  }
</script>

<div class="min-h-screen bg-background text-foreground font-sans flex flex-col">
  <div class="max-w-280 mx-auto px-4 sm:px-8 pt-7 w-full">
    <Masthead />
  </div>

  <!-- Chat body: heading pinned top, input pinned bottom, middle area swaps -->
  <div class="flex-1 flex flex-col max-w-180 mx-auto w-full px-4 sm:px-8">
    <div class="mb-6 pt-0 shrink-0">
      <h1 class="text-lg leading-none">chat</h1>
      <p class="text-sm text-muted-foreground mt-3">Ask your memos.</p>
    </div>

    <!-- Content + input: flex-1 so input always sticks to bottom -->
    <div class="flex-1 flex flex-col min-h-0">
      {#if chat.messages.length === 0}
        <div class="flex-1 flex items-center justify-center">
          <p class="font-serif italic text-lg text-muted-foreground">喵？今天过的怎么样</p>
        </div>
      {:else}
        <div class="flex-1 flex flex-col gap-4 py-4" role="log">
          {#each chat.messages as msg (msg.id)}
            {#if msg.role === "assistant"}
              {const msgText = $derived(
                msg.steps
                  .flatMap((step) =>
                    step.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])),
                  )
                  .join("\n")
                  .trim(),
              )}
              <div class="flex items-start gap-2.5">
                <UserAvatar src="/favicon.png" name="AI" size="sm" />
                <div class="flex-1 min-w-0 pt-0.5">
                  {#if msg.steps.length}
                    <div class="flex flex-col gap-2">
                      {#each msg.steps as step, stepIndex (stepIndex)}
                        {#each step.parts as part, partIndex (partIndex)}
                          {#if part.type === "tool"}
                            {#if
                              part.toolName === "search_memos" && part.state === "output-available"
                            }
                              <MemoSearchResults output={part.output} />
                            {:else if
                              VISUAL_TOOLS.has(part.toolName) && part.state !== "output-error"
                            }
                              <VisualCard {part} streaming={part.state !== "output-available"} />
                            {:else}
                              <Collapsible>
                                <CollapsibleTrigger
                                  class="w-fit font-mono text-xs text-muted-foreground"
                                  aria-label={`Toggle ${part.toolName} tool details`}
                                >
                                  <ChevronRight size={14} />
                                  <code class="text-foreground">{part.toolName}</code>
                                  <span class="min-w-0 truncate">
                                    {part.state.replaceAll("-", " ")}
                                  </span>
                                </CollapsibleTrigger>

                                <CollapsiblePanel>
                                  <div class="flex flex-col gap-2 pb-1">
                                    {#if Object.keys(part.input).length}
                                      <div class="tool-detail">
                                        <span>arguments</span>
                                        <pre>{JSON.stringify(part.input, null, 2)}</pre>
                                      </div>
                                    {/if}
                                    {#if part.state === "output-available"}
                                      <div class="tool-detail">
                                        <span>result</span>
                                        <pre>{
                                          typeof part.output === "string"
                                            ? part.output
                                            : JSON.stringify(part.output, null, 2)
                                        }</pre>
                                      </div>
                                    {:else if part.state === "output-error"}
                                      <div class="tool-detail">
                                        <span>error</span>
                                        <pre>{part.errorText}</pre>
                                      </div>
                                    {/if}
                                  </div>
                                </CollapsiblePanel>
                              </Collapsible>
                            {/if}
                          {:else if part.text.trim()}
                            <MarkdownContent content={part.text} class="bubble-md" />
                          {/if}
                        {/each}
                      {/each}
                    </div>
                  {/if}
                  {#if msgText && !isStreaming}
                    <CopyButton text={msgText} />
                  {/if}
                  {#if
                    isStreaming && msg === chat.messages.at(-1) && !msg.steps.at(-1)?.parts.length
                  }
                    <ThinkingIndicator />
                  {/if}
                </div>
              </div>
            {:else}
              <div class="flex flex-row-reverse items-start gap-2.5">
                <UserAvatar src={user.image} name={user.name} size="sm" />
                <div data-slot="message" data-align="end">
                  <div data-slot="message-content">
                    {#each msg.parts as part, index (index)}{part.text}{/each}
                  </div>
                </div>
              </div>
            {/if}
          {/each}
          {#if isStreaming && chat.messages.at(-1)?.role !== "assistant"}
            <div class="flex items-center gap-2.5">
              <UserAvatar src="/favicon.png" name="AI" size="sm" />
              <ThinkingIndicator />
            </div>
          {/if}
        </div>
      {/if}

      {#if chat.error}
        <p class="mt-3 text-sm text-muted-foreground">Error: {chat.error.message}</p>
      {/if}

      <!-- Input: always at the bottom, no jump -->
      <div
        class="shrink-0 sticky bottom-0 pt-3 pb-6 mt-4 bg-linear-to-b from-transparent to-background"
      >
        <form
          data-slot="message-input"
          onsubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <Textarea
            bind:value={draft}
            autoResize
            submitShortcut="enter"
            rows={1}
            placeholder="Message…"
            aria-label="Message…"
          />
          <Button
            type="submit"
            data-variant="default"
            data-size="icon"
            aria-label="Send"
            disabled={!canSend}
          >
            <ArrowUp size={16} />
          </Button>
        </form>
      </div>
    </div>
  </div>
</div>

<style>
  .tool-detail {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .tool-detail span {
    font-family: var(--font-mono);
    font-size: 10.5px;
    line-height: 1.4;
    color: var(--color-muted-foreground);
    text-transform: uppercase;
  }

  .tool-detail pre {
    max-width: min(100%, 640px);
    max-height: 260px;
    margin: 0;
    overflow: auto;
    border-radius: 4px;
    background: var(--color-muted);
    padding: 8px 10px;
    font-family: var(--font-mono);
    font-size: 11.5px;
    line-height: 1.55;
    color: var(--color-foreground);
    white-space: pre-wrap;
    word-break: break-word;
  }
</style>
