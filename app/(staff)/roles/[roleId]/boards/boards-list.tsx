"use client";

import { useState } from "react";
import Link from "@/components/controls/link";
import { Card } from "@/components/display/card";
import { ChevronDown, ExternalLink } from "@/components/icons/icons";
import { link as linkClass } from "@/components/controls/styles";
import { richResultsUrl } from "@/data/hiring/board-links";
import type { BoardPostRow } from "@/data/hiring/board-posts";
import { JOB_BOARDS, MANUAL_BOARDS } from "@/data/hiring/job-boards";
import { BoardRow } from "./board-row";
import { OtherRows } from "./other-board-rows";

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
