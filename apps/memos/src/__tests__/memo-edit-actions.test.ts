import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Memo } from "#lib/types.ts";

const { apiUpdateMemo, refresh } = vi.hoisted(() => ({
  apiUpdateMemo: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@void/svelte", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("#lib/services/memos.ts", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  apiUpdateMemo,
}));
vi.mock("@ui-sdk/svelte/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { createEditActions } from "#lib/state/memo-actions.svelte.ts";

const firstMemo = {
  id: "first",
  content: "Original",
  tags: [],
  createdAt: "2026-08-20T00:00:00.000Z",
  updatedAt: "2026-08-20T00:00:00.000Z",
  visibility: "private",
  pinned: false,
  favorite: false,
  archived: false,
} satisfies Memo;

const secondMemo = {
  ...firstMemo,
  id: "second",
  content: "Second",
} satisfies Memo;

describe("memo edit actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("saves the current draft before opening another memo", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json({ memo: firstMemo }))
      .mockResolvedValueOnce(Response.json({ memo: secondMemo }));
    apiUpdateMemo.mockImplementation(async () => {});

    const edit = createEditActions();
    await edit.start(firstMemo);
    edit.editContent = "Changed";
    await edit.start(secondMemo);

    expect(apiUpdateMemo).toHaveBeenCalledWith("first", {
      content: "Changed",
      visibility: "private",
    });
    expect(refresh).toHaveBeenCalledOnce();
    expect(edit.editingId).toBe("second");
    expect(edit.editContent).toBe("Second");
  });

  it("keeps the current draft when autosave fails", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ memo: firstMemo }));
    apiUpdateMemo.mockRejectedValue(new Error("offline"));

    const edit = createEditActions();
    await edit.start(firstMemo);
    edit.editContent = "Changed";
    await edit.start(secondMemo);

    expect(fetch).toHaveBeenCalledOnce();
    expect(edit.editingId).toBe("first");
    expect(edit.editContent).toBe("Changed");
  });
});
