/** What can be done to a board post from its row: the menu items, and running a take-down or undo. */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { postStatus } from "@/data/hiring/board-post-status";
import type { BoardPostRow } from "@/data/hiring/board-posts";
import { announceSaved } from "@/components/display/saved-message";
import { takeDownPostAction, undoPostAction } from "./actions";
import type { RowMenuItem } from "./row-menu";

/** Runs a take-down or undo and shows what went wrong. */
export function useRowAction() {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function act(run: () => Promise<{ ok: boolean; error?: { message: string } }>, done: string) {
    setProblem(null);
    start(async () => {
      const result = await run();
      if (!result.ok) {
        setProblem(result.error?.message ?? "Couldn't save.");
        return;
      }
      announceSaved(done);
      router.refresh();
    });
  }
  return { problem, pending, act };
}

/** The ⋯ items of a post: what can be done depends on its status. */
export function postItems(post: BoardPostRow, today: string, prefix: (what: string) => string, run: ReturnType<typeof useRowAction>, edit: () => void): RowMenuItem[] {
  const kind = postStatus(post, today).kind;
  const items: RowMenuItem[] = [];
  if (kind === "posted" || kind === "ended") {
    items.push({ label: "Edit dates", testId: prefix("edit"), onSelect: edit });
    items.push({ label: "Mark taken down", testId: prefix("takedown"), disabled: run.pending, onSelect: () => run.act(() => takeDownPostAction(post.id), "Marked taken down") });
  }
  items.push({ label: "Undo", testId: prefix("undo"), disabled: run.pending, onSelect: () => run.act(() => undoPostAction(post.id, post.takenDownOn ? "taken_down" : "posted"), "Undone") });
  return items;
}
