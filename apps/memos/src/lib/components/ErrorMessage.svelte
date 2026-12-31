<script lang="ts">
  let { status, message }: { status: number; message: string } = $props();
</script>

<main
  class="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4 text-center text-foreground font-sans"
>
  <h1 class="font-serif text-4xl font-semibold">{status}</h1>
  <p class="text-sm text-muted-foreground">{message}</p>
  <a href="/" class="text-sm text-muted-foreground hover:text-foreground transition-colors">
    ← My Memos
  </a>
</main>
