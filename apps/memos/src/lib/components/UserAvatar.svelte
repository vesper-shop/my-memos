<script lang="ts">
  import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/svelte/avatar";

  interface Props {
    src: string | null;
    name: string;
    size: "sm" | "lg";
  }

  let { src, name, size }: Props = $props();
</script>

<Avatar data-size={size}>
  {#if src}
    <AvatarImage {src} alt="" />
  {/if}
  <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
</Avatar>
