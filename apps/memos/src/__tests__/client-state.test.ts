import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Memo } from "#lib/types.ts";

const navigation = vi.hoisted(() => ({ goto: vi.fn(), invalidateAll: vi.fn(async () => {}) }));
vi.mock("$app/navigation", () => navigation);

import { Chat } from "#lib/chat/chat.svelte.ts";
import type { ChatEvent } from "#lib/chat/types.ts";
import {
  apiCreateMemo,
  apiDeleteMemo,
  apiImportXPost,
  apiListMemos,
  apiUpdateMemo,
} from "#lib/services/memos.ts";
import { createDeleteActions, createMemoChanges } from "#lib/state/memo-actions.svelte.ts";
import { createTagAutocomplete } from "#lib/state/tag-autocomplete.svelte.ts";
import { dismiss, showToast, toasts } from "#lib/state/toast.svelte.ts";
import { updateQuery } from "#lib/utils/index.ts";

const memo: Memo = {
  id: "m1",
  content: "Hello",
  tags: [],
  createdAt: "2026-08-20T00:00:00.000Z",
  updatedAt: "2026-08-20T00:00:00.000Z",
  visibility: "private",
  pinned: false,
  favorite: false,
  archived: false,
};

const failing = (message: string, status = 400) =>
  vi.fn(async () => Response.json({ error: message }, { status }));
const ok = (body: object = {}) => vi.fn(async () => Response.json(body));

function stream(chunks: string[]) {
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
    }),
  );
}
const lines = (...events: ChatEvent[]) => events.map((event) => `${JSON.stringify(event)}\n`);

beforeEach(() => {
  vi.clearAllMocks();
  toasts.splice(0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("chat store", () => {
  it("streams an assistant turn with text and tool calls", async () => {
    const [step, ...rest] = lines(
      { type: "assistant-step" },
      { type: "text-delta", delta: "Hel" },
      { type: "text-delta", delta: "lo" },
      { type: "tool-input", toolCallId: "t1", toolName: "search", input: {} },
      { type: "tool-input", toolCallId: "t1", toolName: "search_memos", input: { q: "tea" } },
      { type: "tool-output", toolCallId: "t1", output: { memos: [] } },
      { type: "tool-input", toolCallId: "t2", toolName: "fetch", input: {} },
      { type: "tool-error", toolCallId: "t2", errorText: "offline" },
      { type: "tool-output", toolCallId: "missing", output: null },
      { type: "assistant-step" },
      { type: "text-delta", delta: "Done" },
    );
    const joined = rest.join("");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        stream([step, joined.slice(0, 40), joined.slice(40), JSON.stringify({ type: "finish" })]),
      ),
    );
    const chat = new Chat();
    await chat.sendMessage("hi");
    expect(chat.status).toBe("ready");
    expect(chat.error).toBeNull();
    expect(chat.messages[1]).toMatchObject({
      role: "assistant",
      steps: [
        {
          parts: [
            { type: "text", text: "Hello" },
            { state: "output-available", toolName: "search_memos", output: { memos: [] } },
            { state: "output-error", errorText: "offline" },
          ],
        },
        { parts: [{ type: "text", text: "Done" }] },
      ],
    });
  });

  it("reports failed, broken and incomplete streams", async () => {
    const chat = new Chat();
    await chat.sendMessage("  ");
    expect(chat.messages).toHaveLength(0);

    const attempts: [Response, string][] = [
      [new Response("", { status: 500 }), "Chat request failed (500)."],
      [new Response(null), "Chat response has no body."],
      [stream(lines({ type: "error", message: "Model down" })), "Model down"],
      [stream(lines({ type: "assistant-step" })), "Chat stream ended unexpectedly."],
      [
        stream(lines({ type: "text-delta", delta: "x" })),
        "Chat event arrived before an assistant message started.",
      ],
    ];
    for (const [response, message] of attempts) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => response),
      );
      await chat.sendMessage("hi");
      expect(chat.status).toBe("error");
      expect(chat.error).toMatchObject({ message });
    }
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject("offline")),
    );
    await chat.sendMessage("hi");
    expect(chat.error).toMatchObject({ message: "Chat request failed." });
  });
});

describe("memo API client", () => {
  it("returns data and raises server messages", async () => {
    vi.stubGlobal("fetch", ok());
    await expect(apiCreateMemo("x", "public")).resolves.toBeUndefined();
    await expect(apiImportXPost("https://x.com/a/status/1", "public")).resolves.toEqual({
      success: true,
    });
    await expect(apiUpdateMemo("m1", { pinned: true })).resolves.toBeUndefined();
    await expect(apiDeleteMemo("m1")).resolves.toBeUndefined();
    vi.stubGlobal("fetch", ok({ memos: [memo], nextCursor: null }));
    await expect(apiListMemos("/api/memos")).resolves.toEqual({ memos: [memo], nextCursor: null });

    vi.stubGlobal("fetch", failing("Nope"));
    await expect(apiCreateMemo("x", "public")).rejects.toThrow("Nope");
    await expect(apiImportXPost("bad", "public")).resolves.toEqual({
      success: false,
      error: "Nope",
    });
    await expect(apiListMemos("/api/memos")).rejects.toThrow("Nope");
    await expect(apiUpdateMemo("m1", {})).rejects.toThrow("Nope");
    await expect(apiDeleteMemo("m1")).rejects.toThrow("Nope");
  });
});

describe("memo actions", () => {
  it("applies one change per memo at a time", async () => {
    vi.stubGlobal("fetch", ok());
    const changes = createMemoChanges();
    changes.togglePin(memo);
    expect(changes.isPending("m1", "pin")).toBe(true);
    expect(changes.isPending("m1", "favorite")).toBe(false);
    changes.toggleFavorite(memo);
    await vi.waitFor(() => expect(changes.isPending("m1", "pin")).toBe(false));
    expect(toasts.map((toast) => toast.title)).toEqual(["Memo pinned"]);

    for (const run of [
      () => changes.togglePin({ ...memo, pinned: true }),
      () => changes.toggleFavorite(memo),
      () => changes.toggleFavorite({ ...memo, favorite: true }),
      () => changes.archive("m1"),
      () => changes.restore("m1"),
    ]) {
      const shown = toasts.length;
      run();
      await vi.waitFor(() => expect(toasts).toHaveLength(shown + 1));
    }
    expect(toasts.map((toast) => toast.title)).toEqual([
      "Memo pinned",
      "Memo unpinned",
      "Memo added to favorites",
      "Memo unfavorited",
      "Memo archived",
      "Memo restored",
    ]);
  });

  it("explains failed changes and deletions", async () => {
    vi.stubGlobal("fetch", failing("Gone", 404));
    const changes = createMemoChanges();
    changes.archive("m1");
    await vi.waitFor(() => expect(toasts).toHaveLength(1));
    expect(toasts[0]).toMatchObject({ title: "Failed to archive memo", description: "Gone" });

    const deletion = createDeleteActions();
    deletion.confirm();
    deletion.request("m1");
    expect(deletion).toMatchObject({ pendingDeleteId: "m1", showDeleteDialog: true });
    deletion.confirm();
    expect(deletion.isDeleting).toBe(true);
    await vi.waitFor(() => expect(deletion.isDeleting).toBe(false));
    expect(toasts[1]).toMatchObject({ title: "Failed to delete memo", description: "Gone" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    deletion.request("m1");
    deletion.confirm();
    await vi.waitFor(() => expect(deletion.pendingDeleteId).toBeNull());
    expect(toasts[2]).toMatchObject({ title: "Memo deleted" });
    deletion.request("m2");
    deletion.showDeleteDialog = false;
    deletion.cancel();
    expect(deletion.pendingDeleteId).toBeNull();
  });
});

describe("tag autocomplete", () => {
  const key = (name: string) => {
    const prevent = vi.fn();
    return { event: { key: name, preventDefault: prevent }, prevent };
  };

  it("suggests tags after a hash and inserts the chosen one", () => {
    const names = ["life", "learning", "code"];
    const ac = createTagAutocomplete(() => names);
    ac.onValueChange("Today #l");
    expect(ac.open).toBe(true);
    expect(ac.suggestions).toEqual(["life", "learning"]);
    ac.activeIndex = 1;
    const tab = key("Tab");
    expect(ac.onKeydown(tab.event)).toBe("Today #learning ");
    expect(tab.prevent).toHaveBeenCalled();
    expect(ac.open).toBe(false);
    expect(ac.onKeydown(key("Tab").event)).toBeNull();

    ac.onValueChange("#");
    expect(ac.suggestions).toEqual(names);
    expect(ac.onKeydown(key("Escape").event)).toBeNull();
    expect(ac.open).toBe(false);
    ac.onValueChange("#c");
    expect(ac.onKeydown(key("Enter").event)).toBeNull();
    ac.close();
    expect(ac.open).toBe(false);
    ac.onValueChange("plain");
    expect(ac.select("code")).toBeNull();
  });

  it("stays closed without known tags", () => {
    const ac = createTagAutocomplete(() => []);
    ac.onValueChange("#x");
    expect(ac.open).toBe(false);
    expect(ac.suggestions).toEqual([]);
  });
});

describe("toasts and query updates", () => {
  it("dismisses toasts after a delay", () => {
    vi.useFakeTimers();
    showToast("success", "Saved");
    expect(toasts).toHaveLength(1);
    vi.advanceTimersByTime(4000);
    expect(toasts).toHaveLength(0);
    dismiss("missing");
  });

  it("writes filters into the URL", () => {
    vi.stubGlobal("window", { location: { href: "https://memos.example.com/?search=old&tags=a" } });
    updateQuery({ search: null, tags: ["life", "code"], sort: "updated", view: [] });
    expect(navigation.goto).toHaveBeenCalledWith("/?tags=life%2Ccode&sort=updated", {
      reset: false,
    });
  });
});
