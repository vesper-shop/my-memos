<script lang="ts">
  import {
    TriggerMenu,
    TriggerMenuContent,
    TriggerMenuInput,
    TriggerMenuItem,
    TriggerMenuList,
  } from "@ui-sdk/svelte/trigger-menu";

  interface Props {
    value: string;
    tags: string[];
    placeholder: string;
    class: string;
    onsubmit: () => void;
  }

  let { value = $bindable(), tags, placeholder, class: className, onsubmit }: Props = $props();

  let query = $state("");
  const matches = $derived(tags.filter((tag) => tag.toLowerCase().startsWith(query.toLowerCase())));
</script>

<TriggerMenu
  triggers={[{ char: "#", pattern: /[\p{Letter}\p{Number}_\-/]/u }]}
  onQueryChange={(text) => (query = text)}
>
  <TriggerMenuInput>
    {#snippet render({ props })}
      <textarea
        {...props}
        bind:value
        {placeholder}
        aria-label="Memo"
        class={["md-editor", className]}
        onkeydowncapture={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            onsubmit();
          }
        }}
      ></textarea>
    {/snippet}
  </TriggerMenuInput>
  <TriggerMenuContent>
    <TriggerMenuList>
      {#each matches as tag (tag)}
        <TriggerMenuItem value={tag}>{tag}</TriggerMenuItem>
      {/each}
    </TriggerMenuList>
  </TriggerMenuContent>
</TriggerMenu>
