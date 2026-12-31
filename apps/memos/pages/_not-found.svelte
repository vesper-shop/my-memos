<script lang="ts">
  import type { ErrorPageProps } from "@void/svelte";
  import ErrorMessage from "#lib/components/ErrorMessage.svelte";

  let { error }: ErrorPageProps = $props();
</script>

<ErrorMessage status={error.status} message={error.message} />
