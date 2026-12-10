import { invalidateAll } from "$app/navigation";
import {
  apiDeleteMemo,
  apiUpdateMemo,
  memoSchema,
  type MemoUpdateInput,
} from "#lib/services/memos.ts";
import { showToast } from "#lib/state/toast.svelte.ts";
import type { Memo, MemoVisibility } from "#lib/types.ts";
import { z } from "zod";

export function createEditActions() {
  let editingId = $state<string | null>(null);
  let editContent = $state("");
  let editVisibility = $state<MemoVisibility>("private");
  let savedContent = "";
  let savedVisibility: MemoVisibility = "private";
  let isUpdating = $state(false);

  async function start(memo: Memo) {
    if (editingId === memo.id || isUpdating) return;

    if (editingId && !(await save(editingId))) return;

    const response = await fetch(`/api/memos/${memo.id}`);
    if (!response.ok) {
      showToast("error", `Failed to load memo (${response.status})`);
      return;
    }
    const latest = z.object({ memo: memoSchema }).parse(await response.json()).memo;
    editingId = latest.id;
    editContent = latest.content;
    editVisibility = latest.visibility;
    savedContent = latest.content;
    savedVisibility = latest.visibility;
  }

  function cancel() {
    if (isUpdating) return;
    editingId = null;
    editContent = "";
    savedContent = "";
  }

  async function save(id: string): Promise<boolean> {
    if (editingId !== id || !editContent.trim() || isUpdating) return false;

    if (editContent === savedContent && editVisibility === savedVisibility) {
      cancel();
      return true;
    }

    isUpdating = true;
    return apiUpdateMemo(id, { content: editContent, visibility: editVisibility })
      .then(
        async () => {
          editingId = null;
          editContent = "";
          savedContent = "";
          await invalidateAll();
          showToast("success", "Memo updated");
          return true;
        },
        () => {
          showToast("error", "Failed to update memo");
          return false;
        },
      )
      .finally(() => {
        isUpdating = false;
      });
  }

  return {
    get editingId() {
      return editingId;
    },
    get editContent() {
      return editContent;
    },
    set editContent(v: string) {
      editContent = v;
    },
    get editVisibility() {
      return editVisibility;
    },
    set editVisibility(v: MemoVisibility) {
      editVisibility = v;
    },
    get isUpdating() {
      return isUpdating;
    },
    start,
    cancel,
    save,
  };
}

export function createDeleteActions() {
  let pendingDeleteId = $state<string | null>(null);
  let showDeleteDialog = $state(false);
  let isDeleting = $state(false);

  function request(id: string) {
    pendingDeleteId = id;
    showDeleteDialog = true;
  }

  function cancel() {
    showDeleteDialog = false;
    pendingDeleteId = null;
  }

  function confirm() {
    if (!pendingDeleteId || isDeleting) return;
    isDeleting = true;
    apiDeleteMemo(pendingDeleteId)
      .then(async () => {
        showDeleteDialog = false;
        pendingDeleteId = null;
        await invalidateAll();
        showToast("success", "Memo deleted");
      })
      .catch((error) => {
        showToast(
          "error",
          "Failed to delete memo",
          error instanceof Error ? error.message : String(error),
        );
        showDeleteDialog = false;
      })
      .finally(() => {
        isDeleting = false;
      });
  }

  return {
    get pendingDeleteId() {
      return pendingDeleteId;
    },
    get showDeleteDialog() {
      return showDeleteDialog;
    },
    set showDeleteDialog(v: boolean) {
      showDeleteDialog = v;
    },
    get isDeleting() {
      return isDeleting;
    },
    request,
    cancel,
    confirm,
  };
}

type MemoChange = "pin" | "favorite" | "archive" | "restore";

export function createMemoChanges() {
  let pending = $state<{ id: string; change: MemoChange } | null>(null);

  function apply(
    id: string,
    change: MemoChange,
    input: MemoUpdateInput,
    success: string,
    failure: string,
  ) {
    if (pending) return;
    pending = { id, change };
    apiUpdateMemo(id, input)
      .then(async () => {
        await invalidateAll();
        showToast("success", success);
      })
      .catch((error) => {
        showToast("error", failure, error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        pending = null;
      });
  }

  return {
    isPending: (id: string, change: MemoChange) =>
      pending !== null && pending.id === id && pending.change === change,
    togglePin: (memo: Memo) =>
      apply(
        memo.id,
        "pin",
        { pinned: !memo.pinned },
        memo.pinned ? "Memo unpinned" : "Memo pinned",
        "Failed to update memo",
      ),
    toggleFavorite: (memo: Memo) =>
      apply(
        memo.id,
        "favorite",
        { favorite: !memo.favorite },
        memo.favorite ? "Memo unfavorited" : "Memo added to favorites",
        "Failed to update memo",
      ),
    archive: (id: string) =>
      apply(id, "archive", { archived: true }, "Memo archived", "Failed to archive memo"),
    restore: (id: string) =>
      apply(id, "restore", { archived: false }, "Memo restored", "Failed to restore memo"),
  };
}
