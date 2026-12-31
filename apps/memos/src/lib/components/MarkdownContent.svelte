<script lang="ts">
  import { stripHashtags } from "#lib/utils/tags.ts";
  import { renderMarkdown } from "#lib/utils/markdown.ts";

  interface Props {
    content: string;
    class?: string;
    stripTags?: boolean;
  }

  let { content, class: className, stripTags }: Props = $props();

  const html = $derived(renderMarkdown(stripTags ? stripHashtags(content) : content));
</script>

<div class={["md-content", className]}>
  {@html html}
</div>
