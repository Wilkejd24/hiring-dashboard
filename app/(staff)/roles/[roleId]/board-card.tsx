"use client";

// A candidate's card on the stage board.

import Link from "@/components/controls/link";
import { Avatar } from "@/components/display/avatar";
import { chipClass } from "@/components/display/chip";
import { NeedsYouChip, OutcomeBadge, RatingBadge } from "@/components/candidate/badges";
import { CandidateActions } from "./row-actions";
import type { BoardCard } from "./board-types";

/** One candidate on the stage board. */
export function CandidateCard({
  card: c,
  dragged,
  onPointerDown,
  onMove,
}: {
  card: BoardCard;
  /** It is the one being dragged. */
  dragged: boolean;
  onPointerDown: (event: React.PointerEvent) => void;
  /** "Move to stage" was chosen in its ⋯ menu. */
  onMove: () => void;
}) {
  return (
    <li
      data-testid="board-card"
      onPointerDown={onPointerDown}
      onDragStart={(e) => e.preventDefault()}
      className={`relative flex flex-col gap-1.5 rounded-(--radius) border border-border bg-surface p-2.5 text-sm shadow-card select-none ${c.movable ? "cursor-grab" : ""} ${dragged ? "opacity-40" : ""} ${c.outcome ? "text-text-muted" : ""}`}
    >
      <div className="flex items-center gap-2">
        <Avatar name={c.name} id={c.id} size={28} />
        <Link href={c.href} draggable={false} className="min-w-0 font-semibold text-text no-underline after:absolute after:inset-0 hover:underline">
          {c.name}
        </Link>
        {c.notOpened ? (
          <span className="inline-flex" title="Not opened">
            <span aria-hidden="true" className="size-2 rounded-full bg-info-text" />
            <span className="sr-only">Not opened</span>
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1 empty:hidden">
        {c.outcome ? <OutcomeBadge outcome={c.outcome} /> : null}
        {c.rating ? <RatingBadge rating={c.rating} /> : null}
        {c.needs.slice(0, 1).map((label) => (
          <NeedsYouChip key={label} label={label} />
        ))}
        {c.needs.length > 1 ? (
          <span className={chipClass("neutral")} title={c.needs.slice(1).join(", ")}>
            +{c.needs.length - 1}
          </span>
        ) : null}
      </div>
      <div className="flex min-h-[30px] items-center justify-between gap-2 max-[759px]:min-h-11">
        <span className="text-xs font-semibold text-text-muted tabular-nums">
          {c.contact ? <>Last contact {c.contact}</> : null}
        </span>
        <CandidateActions
          person={c.person}
          onChoose={(action) => {
            if (action !== "move") return false;
            onMove();
            return true;
          }}
        />
      </div>
    </li>
  );
}
