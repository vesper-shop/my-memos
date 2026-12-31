<script lang="ts">
  import { onMount, type Component } from "svelte";
  import { useRouter, useShared } from "@void/svelte";
  import type { RoutePath } from "void/routes";
  import { revealTheme } from "@my-design/ui/theme";
  import { Button } from "@ui-sdk/svelte/button";
  import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/svelte/popover";
  import {
    Home,
    Heart,
    Archive,
    MessageSquare,
    Sun,
    Moon,
    LogIn,
    LogOut,
    Globe,
    UserRound,
  } from "@lucide/svelte";
  import { signIn, signOut } from "#lib/services/auth.ts";
  import { toast } from "@ui-sdk/svelte/toast";
  import IconButton from "#lib/components/IconButton.svelte";
  import UserAvatar from "#lib/components/UserAvatar.svelte";
  import { updateQuery } from "#lib/utils/index.ts";
  import type { MemoStats, TagCount } from "#lib/types.ts";

  interface Props {
    memoStats?: MemoStats;
    tags?: TagCount[];
    viewAsPublic?: boolean;
  }

  const THEME_KEY = "my-memos:theme";
  const NAV_ITEMS = [
    { href: "/", label: "Home", Icon: Home, requiresAuth: false },
    { href: "/favorites", label: "Favorites", Icon: Heart, requiresAuth: true },
    { href: "/archive", label: "Archive", Icon: Archive, requiresAuth: true },
    { href: "/chat", label: "Chat", Icon: MessageSquare, requiresAuth: true },
  ] satisfies { href: RoutePath; label: string; Icon: Component; requiresAuth: boolean }[];

  let { memoStats, tags = [], viewAsPublic = false }: Props = $props();

  const router = useRouter();
  const shared = useShared();

  let isDark = $state(false);

  onMount(() => {
    isDark = document.documentElement.classList.contains("dark");
  });

  function toggleTheme(event: MouseEvent) {
    isDark = !isDark;
    localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
    revealTheme(
      () => document.documentElement.classList.toggle("dark", isDark),
      event.target instanceof Element ? event.target.closest("button") : null,
    );
  }

  function handleNav(href: RoutePath, requiresAuth: boolean) {
    if (requiresAuth && !shared.user) {
      toast.error("Please sign in", { description: "You need to sign in to access this page" });
      return;
    }
    router.visit(href);
  }
</script>

<header
  class="flex flex-col gap-4 lg:flex-row lg:items-end lg:gap-5 pb-4 border-b border-border mb-4"
>
  <!-- wordmark -->
  <div class="flex flex-col gap-1.5 shrink-0">
    <p class="font-mono text-[10px] tracking-[0.18em] uppercase text-muted-foreground">
      {new Date().toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })}
    </p>
    <div class="flex items-baseline gap-3">
      <svelte:element
        this={router.url.pathname === "/" ? "h1" : "span"}
        class="font-serif font-semibold tracking-tight leading-none text-foreground relative masthead-wordmark"
      >
        my memos
        <span class="absolute left-0 -bottom-1.75 h-0.75 w-13 rounded-sm bg-accent"></span>
      </svelte:element>
      <span class="font-serif text-sm text-muted-foreground pb-0.5 hidden lg:inline">
        私のノート
      </span>
      {#if memoStats && memoStats.total > 0}
        <span class="font-mono text-xs text-muted-foreground pt-0.5 hidden lg:inline">
          <strong class="text-foreground font-semibold">{memoStats.total}</strong> entries
          {#if memoStats.today > 0}
            &nbsp;·&nbsp;<strong class="text-foreground font-semibold">{memoStats.today}</strong>
            today
          {/if}
        </span>
      {/if}
    </div>
  </div>

  <div class="flex items-center justify-between gap-2 lg:flex-1 lg:justify-end lg:gap-4">
    <!-- nav -->
    <nav class="flex gap-1 lg:pr-3 lg:mr-1 lg:border-r lg:border-border">
      {#each NAV_ITEMS as { href, label, Icon, requiresAuth } (href)}
        {const active = $derived(router.url.pathname === href)}
        <button
          type="button"
          onclick={() => handleNav(href, requiresAuth)}
          aria-label={label}
          class="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs transition-colors
            {active
            ? 'text-accent bg-accent/10'
            : 'text-muted-foreground hover:text-foreground hover:bg-muted'}"
        >
          <Icon size={13} />
          <span class="hidden lg:inline">{label}</span>
        </button>
      {/each}
    </nav>

    <!-- theme + avatar -->
    <div class="flex items-center gap-2 shrink-0">
      {#if shared.user}
        <IconButton
          label={viewAsPublic ? "View as private" : "View as public"}
          onclick={() => updateQuery(router, { view: viewAsPublic ? null : "public" })}
        >
          {#if viewAsPublic}<UserRound size={15} />{:else}<Globe size={15} />{/if}
        </IconButton>
      {/if}
      <IconButton
        label={isDark ? "Switch to light mode" : "Switch to dark mode"}
        onclick={toggleTheme}
      >
        {#if isDark}<Sun size={15} />{:else}<Moon size={15} />{/if}
      </IconButton>
      {#if shared.user}
        <Popover>
          <PopoverTrigger aria-label={shared.user.name} class="rounded-full">
            <UserAvatar src={shared.user.image} name={shared.user.name} size="sm" />
          </PopoverTrigger>
          <PopoverContent side="bottom" align="end" class="w-52 justify-items-center">
            <UserAvatar src={shared.user.image} name={shared.user.name} size="lg" />
            <p class="font-medium">{shared.user.name}</p>
            <Button data-variant="outline" data-size="sm" class="w-full" onclick={() => signOut()}>
              <LogOut size={13} />Sign out
            </Button>
          </PopoverContent>
        </Popover>
      {:else}
        <Popover>
          <PopoverTrigger>
            {#snippet render({ props })}
              <Button
                {...props}
                data-variant="ghost"
                data-size="icon-sm"
                aria-label="Sign in"
                class="text-muted-foreground hover:text-foreground"
              >
                <LogIn size={15} />
              </Button>
            {/snippet}
          </PopoverTrigger>
          <PopoverContent side="bottom" align="end" class="w-52 justify-items-center">
            <p class="text-muted-foreground">Not signed in</p>
            <Button
              data-variant="default"
              data-size="sm"
              class="w-full"
              onclick={() => signIn(router.url.pathname)}
            >
              Sign in with my-auth
            </Button>
          </PopoverContent>
        </Popover>
      {/if}
    </div>
  </div>
</header>

<style>
  .masthead-wordmark {
    font-size: 36px;
  }

  @media (max-width: 639px) {
    .masthead-wordmark {
      font-size: 26px;
    }
  }
</style>
