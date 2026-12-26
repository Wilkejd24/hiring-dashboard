/** One job board's row: its status, apply link, posting buttons and dates dialog. */
import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "@/components/icons/icons";
import { applyLink } from "@/data/hiring/board-links";
import { postStatus } from "@/data/hiring/board-post-status";
import type { BoardPostRow } from "@/data/hiring/board-posts";
import type { JobBoard } from "@/data/hiring/job-boards";
import { addDays } from "@/data/hiring/start-date";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, secondaryButton } from "@/components/controls/styles";
import { editPostAction, markPostedAction } from "./actions";
import { CopyButton, useCopy } from "./copy";
import { DatesDialog } from "./dates-dialog";
import { postItems, useRowAction } from "./post-actions";
import { StatusChip } from "./post-status-chip";
import { RowMenu, type RowMenuItem } from "./row-menu";

const count = (n: number) => `${n} ${n === 1 ? "application" : "applications"}`;

export const ROW = "relative flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-divider px-4 py-3 first:border-t-0";

export function BoardRow({
  board,
  roleId,
  listed,
  origin,
  post,
  applications,
  today,
}: {
  board: JobBoard;
  roleId: string;
  listed: boolean;
  origin: string;
  post: BoardPostRow | undefined;
  applications: number;
  today: string;
}) {
  const [dialog, setDialog] = useState<"mark" | "edit" | null>(null);
  // Set once "Open post page" is pressed: the row then offers "Mark as posted" in its place.
  const [opened, setOpened] = useState(false);
  const run = useRowAction();
  const link = applyLink(origin, roleId, board.key);
  const { copied, failed, shown, copy } = useCopy(link);
  const markButton = useRef<HTMLButtonElement>(null);
  const kind = postStatus(post, today).kind;
  const unposted = kind === "not_posted" || kind === "taken_down";
  const offerMark = opened && unposted && listed;
  // The offer is spent once the board is marked: an Undo goes back to "Open post page".
  if (!unposted && opened) setOpened(false);
  useEffect(() => {
    if (offerMark) markButton.current?.focus();
  }, [offerMark]);

  const openPage = () => window.open(board.postUrl!, "_blank", "noopener,noreferrer");
  const items: RowMenuItem[] = [
    ...(unposted ? [{ label: "Mark as posted", testId: `board-mark-${board.key}`, disabled: !listed, onSelect: () => setDialog("mark") }] : []),
    ...(offerMark ? [{ label: "Open post page again", testId: `board-reopen-${board.key}`, onSelect: openPage }] : []),
    ...(post ? postItems(post, today, (what) => `board-${what}-${board.key}`, run, () => setDialog("edit")) : []),
  ];

  return (
    <li className={ROW} data-testid={`board-row-${board.key}`}>
      <div className="min-w-0 flex-[1_1_16rem] max-[759px]:pr-12">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <b className="text-sm" role="heading" aria-level={4}>
            {board.name}
          </b>
          <span className="text-[13px] text-text-muted">{board.cost}</span>
        </p>
        <p className="text-[13px] text-text-muted">{board.tip}</p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 min-[900px]:w-64">
        <StatusChip post={post} today={today} />
        <span className="text-[13px] tabular-nums text-text-muted" data-testid="board-count">
          {count(applications)}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 max-[759px]:w-full max-[759px]:justify-start min-[900px]:w-[23rem]">
        <CopyButton copied={copied} onClick={() => void copy()} disabled={!listed} testId={`board-copy-${board.key}`} label={`for ${board.name}`}>
          Copy apply link
        </CopyButton>
        {offerMark ? (
          <button ref={markButton} type="button" className={primaryButton} onClick={() => setDialog("mark")} data-testid={`board-offer-${board.key}`}>
            Mark as posted<span className="sr-only"> on {board.name}</span>
          </button>
        ) : (
          <a
            href={board.postUrl!}
            target="_blank"
            rel="noopener noreferrer"
            className={secondaryButton}
            // After the click has been followed: removing the link during it would cancel the new tab.
            onClick={() => window.setTimeout(() => setOpened(true), 0)}
            data-testid={`board-open-${board.key}`}
          >
            Open post page
            <ExternalLink size={16} />
            <span className="sr-only"> for {board.name} (opens in a new tab)</span>
          </a>
        )}
        {/* On a phone the ⋯ sits at the row's top corner, so the two buttons keep one line. */}
        <div className="max-[759px]:absolute max-[759px]:top-1 max-[759px]:right-1">
          <RowMenu label={`More for ${board.name}`} items={items} testId={`board-menu-${board.key}`} />
        </div>
      </div>
      {failed ? (
        <div className="w-full">
          <div ref={shown} className="text-[13px] [overflow-wrap:anywhere]">
            {link}
          </div>
          <p role="status" className="text-[13px] text-text-muted">
            Copying didn&apos;t work here. Press Copy again, or copy the link above by hand.
          </p>
        </div>
      ) : null}
      {run.problem ? (
        <div className="w-full">
          <ErrorBox>{run.problem}</ErrorBox>
        </div>
      ) : null}
      <DatesDialog
        key={`${dialog}-${post?.id}-${post?.postedOn}-${post?.endsOn}`}
        open={dialog !== null}
        title={dialog === "edit" ? `Edit ${board.name} post` : `Mark ${board.name} as posted`}
        initial={dialog === "edit" && post ? { postedOn: post.postedOn, endsOn: post.endsOn ?? "" } : { postedOn: today, endsOn: board.postDays ? addDays(today, board.postDays) : "" }}
        onClose={() => setDialog(null)}
        onSave={(v) => (dialog === "edit" && post ? editPostAction(post.id, v) : markPostedAction(roleId, { boardKey: board.key, ...v }))}
        saved={dialog === "edit" ? "Post changed" : "Marked as posted"}
        testId={`board-dialog-${board.key}`}
        postDays={dialog === "edit" ? null : board.postDays}
      />
    </li>
  );
}
