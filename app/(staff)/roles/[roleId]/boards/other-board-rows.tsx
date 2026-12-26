/** The rows for boards that are not on the list, and the button that adds another. */
import { useState } from "react";
import { Plus } from "@/components/icons/icons";
import { link as linkClass, secondaryButton } from "@/components/controls/styles";
import type { BoardPostRow } from "@/data/hiring/board-posts";
import { ErrorBox } from "@/components/forms/form-messages";
import { editPostAction, markOtherPostedAction } from "./actions";
import { ROW } from "./board-row";
import { DatesDialog } from "./dates-dialog";
import { postItems, useRowAction } from "./post-actions";
import { StatusChip } from "./post-status-chip";
import { RowMenu } from "./row-menu";

/** Boards not on the list: the ones already noted, and one button to add another. */
export function OtherRows({ roleId, listed, posts, today }: { roleId: string; listed: boolean; posts: BoardPostRow[]; today: string }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<BoardPostRow | null>(null);
  const run = useRowAction();
  return (
    <div className="border-t border-divider" data-testid="board-row-other">
      {posts.length > 0 ? (
        <ul>
          {posts.map((p) => (
            <li key={p.id} className={ROW} data-testid="other-post">
              <div className="min-w-0 flex-[1_1_16rem] text-sm [overflow-wrap:anywhere]">
                {p.boardUrl ? (
                  <a href={p.boardUrl} target="_blank" rel="noopener noreferrer" className={`${linkClass} inline-flex items-center max-[759px]:min-h-11`}>
                    {p.boardName}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ) : (
                  <b>{p.boardName}</b>
                )}
              </div>
              <div className="flex items-center gap-2 min-[900px]:w-64">
                <StatusChip post={p} today={today} />
              </div>
              <div className="flex justify-end min-[900px]:w-[23rem]">
                <RowMenu label={`More for ${p.boardName}`} items={postItems(p, today, (what) => `other-${what}`, run, () => setEditing(p))} testId="other-menu" />
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {run.problem ? (
        <div className="px-4 py-2">
          <ErrorBox>{run.problem}</ErrorBox>
        </div>
      ) : null}
      <div className={posts.length > 0 ? "border-t border-divider px-4 py-3" : "px-4 py-3"}>
        <button type="button" className={secondaryButton} disabled={!listed} onClick={() => setAdding(true)} data-testid="other-add">
          <Plus size={16} />
          Add another board
        </button>
      </div>
      <DatesDialog
        key={`add-${adding}`}
        open={adding}
        other
        title="Mark another board as posted"
        initial={{ postedOn: today, endsOn: "" }}
        onClose={() => setAdding(false)}
        onSave={(v) => markOtherPostedAction(roleId, v)}
        saved="Marked as posted"
        testId="other-dialog"
      />
      <DatesDialog
        key={`edit-${editing?.id ?? "none"}`}
        open={editing !== null}
        title={`Edit ${editing?.boardName ?? "post"}`}
        initial={editing ? { postedOn: editing.postedOn, endsOn: editing.endsOn ?? "" } : { postedOn: today, endsOn: "" }}
        onClose={() => setEditing(null)}
        onSave={(v) => editPostAction(editing!.id, v)}
        saved="Post changed"
        testId="other-edit-dialog"
      />
    </div>
  );
}
