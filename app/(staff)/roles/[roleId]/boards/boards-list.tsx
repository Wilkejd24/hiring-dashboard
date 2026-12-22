"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "@/app/ui/link";
import { Card } from "@/app/ui/card";
import { Chip } from "@/app/ui/chip";
import { ChevronDown, ExternalLink, Plus } from "@/app/ui/icons";
import { link as linkClass } from "@/app/ui/styles";
import { applyLink, FEED_PATH, richResultsUrl } from "@/src/hiring/board-links";
import { postStatus } from "@/src/hiring/board-post-status";
import type { BoardPostRow } from "@/src/hiring/board-posts";
import { JOB_BOARDS, MANUAL_BOARDS, type JobBoard } from "@/src/hiring/job-boards";
import { addDays } from "@/src/hiring/start-date";
import { formatChurchDate } from "../../../format";
import { announceSaved, ErrorBox, primaryButton, secondaryButton } from "../../ui";
import { editPostAction, markOtherPostedAction, markPostedAction, takeDownPostAction, undoPostAction } from "./actions";
import { CopyButton, CopyFailed, useCopy } from "./copy";
import { DatesDialog } from "./dates-dialog";
import { RowMenu, type RowMenuItem } from "./row-menu";

const count = (n: number) => `${n} ${n === 1 ? "application" : "applications"}`;

function statusText(post: BoardPostRow | undefined, today: string): string {
  const s = postStatus(post, today);
  switch (s.kind) {
    case "not_posted":
      return "Not posted";
    case "taken_down":
      return `Taken down ${formatChurchDate(s.takenDownOn)}`;
    case "ended":
      return "Ended";
    default:
      return s.endsOn ? `Posted, ends ${formatChurchDate(s.endsOn)}` : `Posted ${formatChurchDate(s.postedOn)}`;
  }
}

function StatusChip({ post, today }: { post: BoardPostRow | undefined; today: string }) {
  const kind = postStatus(post, today).kind;
  return (
    <Chip variant={kind === "posted" ? "success" : kind === "ended" ? "warning" : "neutral"} data-testid="board-status">
      {statusText(post, today)}
    </Chip>
  );
}

const ROW = "relative flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-divider px-4 py-3 first:border-t-0";

/** Runs a take-down or undo and shows what went wrong. */
function useRowAction() {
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
function postItems(post: BoardPostRow, today: string, prefix: (what: string) => string, run: ReturnType<typeof useRowAction>, edit: () => void): RowMenuItem[] {
  const kind = postStatus(post, today).kind;
  const items: RowMenuItem[] = [];
  if (kind === "posted" || kind === "ended") {
    items.push({ label: "Edit dates", testId: prefix("edit"), onSelect: edit });
    items.push({ label: "Mark taken down", testId: prefix("takedown"), disabled: run.pending, onSelect: () => run.act(() => takeDownPostAction(post.id), "Marked taken down") });
  }
  items.push({ label: "Undo", testId: prefix("undo"), disabled: run.pending, onSelect: () => run.act(() => undoPostAction(post.id, post.takenDownOn ? "taken_down" : "posted"), "Undone") });
  return items;
}

export function BoardsList({
  roleId,
  listed,
  origin,
  posts,
  counts,
  today,
}: {
  roleId: string;
  listed: boolean;
  origin: string;
  posts: BoardPostRow[];
  counts: Record<string, number>;
  today: string;
}) {
  // One row per board: its live post, else its most recent taken-down one (posts arrive oldest first).
  const byKey = new Map<string, BoardPostRow>();
  for (const p of posts.filter((x) => x.boardKey !== "other")) {
    const have = byKey.get(p.boardKey);
    if (!have || !p.takenDownOn || have.takenDownOn) byKey.set(p.boardKey, p);
  }
  const rows = (paid: boolean) =>
    MANUAL_BOARDS.filter((b) => b.paid === paid).map((b) => (
      <BoardRow key={b.key} board={b} roleId={roleId} listed={listed} origin={origin} post={byKey.get(b.key)} applications={counts[b.key] ?? 0} today={today} />
    ));
  // A paid board with a post still up must not be hidden.
  const paidInUse = JOB_BOARDS.some((b) => b.paid && byKey.get(b.key) && !byKey.get(b.key)!.takenDownOn);
  // Set once, so undoing a mark does not snap the section shut.
  const [paidOpen] = useState(paidInUse);
  return (
    <Card title="Boards" data-testid="boards-list" bodyClassName="p-0">
      <ul>{rows(false)}</ul>
      <OtherRows roleId={roleId} listed={listed} posts={posts.filter((p) => p.boardKey === "other")} today={today} />
      <details className="group border-t border-divider" open={paidOpen} data-testid="paid-boards">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <ChevronDown size={16} className="-rotate-90 group-open:rotate-0" />
          Paid boards
        </summary>
        <ul className="border-t border-divider">{rows(true)}</ul>
        <p className="border-t border-divider px-4 py-3 text-[13px] text-text-muted">
          Vanderbloemen is a search firm; contact them for a paid search.{" "}
          <Link href="https://vanderbloemen.com/jobs" target="_blank" rel="noopener noreferrer" className={linkClass}>
            Vanderbloemen<span className="sr-only"> (opens in a new tab)</span>
          </Link>
        </p>
      </details>
      <div className="flex flex-col gap-1 border-t border-divider px-4 py-3 text-[13px] text-text-muted">
        <p className="flex flex-wrap items-center gap-x-3">
          Google for Jobs and the church website happen automatically while the role is listed.
          <a href={richResultsUrl(`${origin}/jobs/${roleId}`)} target="_blank" rel="noopener noreferrer" className={`${linkClass} inline-flex items-center gap-1 max-[759px]:min-h-11`} data-testid="board-rich-results">
            Test in Google
            <ExternalLink size={14} />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <Link href="/settings/website" className={`${linkClass} inline-flex items-center max-[759px]:min-h-11`}>
            Website kit
          </Link>
        </p>
        <p>Prices as of Dec 2026.</p>
      </div>
    </Card>
  );
}

function BoardRow({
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
        {board.key === "indeed" ? <FeedLine origin={origin} /> : null}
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

/** Indeed can also read the site's own job feed, if they approve it. We cannot tell whether they have. */
function FeedLine({ origin }: { origin: string }) {
  const { copied, failed, shown, copy } = useCopy(`${origin}${FEED_PATH}`);
  const action = `${linkClass} inline-flex cursor-pointer items-center max-[759px]:min-h-11`;
  return (
    <div className="mt-1 text-[13px] text-text-muted" data-testid="indeed-feed">
      <p>Indeed can pull your jobs automatically once they approve the feed.</p>
      <p className="flex flex-wrap items-center gap-x-4">
        <button type="button" className={action} onClick={() => void copy()} data-testid="indeed-feed-copy">
          {copied ? "Copied" : "Copy feed link"}
        </button>
        <a href="https://www.indeed.com/help/employers/articles/what-is-aggregation?hl=en&co=US" target="_blank" rel="noopener noreferrer" className={action}>
          Indeed&apos;s page
          <span className="sr-only"> about this (opens in a new tab)</span>
        </a>
      </p>
      {failed ? (
        <>
          <div ref={shown} className="[overflow-wrap:anywhere]">
            {origin}
            {FEED_PATH}
          </div>
          <CopyFailed />
        </>
      ) : null}
    </div>
  );
}

/** Boards not on the list: the ones already noted, and one button to add another. */
function OtherRows({ roleId, listed, posts, today }: { roleId: string; listed: boolean; posts: BoardPostRow[]; today: string }) {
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
