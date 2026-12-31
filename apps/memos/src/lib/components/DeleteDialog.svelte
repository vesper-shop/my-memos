<script lang="ts">
  import { Button } from "@ui-sdk/svelte/button";
  import {
    Dialog,
    DialogBackdrop,
    DialogContent,
    DialogDescription,
    DialogTitle,
  } from "@ui-sdk/svelte/dialog";

  interface Props {
    title: string;
    open: boolean;
    deleting: boolean;
    oncancel: () => void;
    onconfirm: () => void;
  }

  let { title, open = $bindable(), deleting, oncancel, onconfirm }: Props = $props();
</script>

<Dialog bind:open>
  <DialogBackdrop />
  <DialogContent>
    <div data-slot="dialog-header">
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>
        This action cannot be undone. The memo will be permanently removed.
      </DialogDescription>
    </div>
    <div data-slot="dialog-footer">
      <Button data-variant="outline" onclick={oncancel} disabled={deleting}>Cancel</Button>
      <Button data-variant="destructive" onclick={onconfirm} disabled={deleting}>
        {deleting ? "Deleting…" : "Delete"}
      </Button>
    </div>
  </DialogContent>
</Dialog>
