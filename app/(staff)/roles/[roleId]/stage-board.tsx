"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "@/app/ui/link";
import { Avatar } from "@/app/ui/avatar";
import { chipClass } from "@/app/ui/chip";
import { button, menuItem } from "@/app/ui/styles";
import type { ApplicationOutcome, ApplicationRating } from "@/src/hiring/model";
import { NeedsYouChip, OutcomeBadge, RatingBadge } from "../badges";
import { moveAction } from "../actions";
import { announceSaved, Dialog, ErrorBox, textButton } from "../ui";
import { HiredDialog } from "./applications/[applicationId]/hired-dialog";
import { moves, ReasonDialog, type Candidate, type Move } from "./applications/[applicationId]/move-menu";

/**
 * Story 17.1: the role's candidates as one column per stage. A card moves by
 * dragging it (mouse or trackpad) or from its Move button; both use the same
 * server action and dialogs as the profile's Move menu. Touch never drags, so
 * scrolling a phone can't move anyone.
 */

export type BoardColumn = { id: string; name: string };

export type BoardCard = {
  id: string;
  name: string;
  href: string;
  stageId: string;
  setupVersion: number;
  rating: ApplicationRating | null;
  outcome: ApplicationOutcome | null;
  /** Ended and archived candidates don't move. */
  movable: boolean;
  notOpened: boolean;
  needs: string[];
  /** The list's last-contact cell, rendered by the server. */
  contact: React.ReactNode;
};

type Stages = Record<number, BoardColumn[]>;

const CONNECTION = "Couldn't reach the dashboard.";
const DRAG_AFTER_PX = 6;
const DECLINE = "decline";
const HIRE = "hire";

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export function StageBoard({
  roleTitle,
  columns,
  cards,
  versionStages,
  currentVersion,
}: {
  roleTitle: string;
  columns: BoardColumn[];
  cards: BoardCard[];
  versionStages: Stages;
  currentVersion: number;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  const [optimistic, moveOptimistically] = useOptimistic(cards, (list, m: { id: string; stageId: string }) =>
    list.map((c) => (c.id === m.id ? { ...c, stageId: m.stageId } : c)),
  );
  // Where a card sits while its reason dialog is open. Newer data from the server drops it.
  const [preview, setPreview] = useState<{ id: string; stageId: string; basis: BoardCard[] } | null>(null);
  const [asking, setAsking] = useState<{ candidate: Candidate; move: Move } | null>(null);
  const [hiring, setHiring] = useState<Candidate | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; over: string | null } | null>(null);
  const saved = useRef(false);
  const refocus = useRef<string | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const stopDrag = useRef<(() => void) | null>(null);

  const shown = preview && preview.basis === cards ? optimistic.map((c) => (c.id === preview.id ? { ...c, stageId: preview.stageId } : c)) : optimistic;
  const stageName = (stageId: string, version: number) =>
    columns.find((c) => c.id === stageId)?.name ?? versionStages[version]?.find((s) => s.id === stageId)?.name ?? "that stage";
  const candidateOf = (c: BoardCard): Candidate => ({ applicationId: c.id, name: c.name, firstName: firstName(c.name), stageText: stageName(c.stageId, c.setupVersion) });

  useEffect(() => () => stopDrag.current?.(), []);

  // A moved card is drawn again in its new column; put the focus back on its Move button.
  useEffect(() => {
    if (!refocus.current || asking || hiring || menuFor) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    const target = board.current?.querySelector<HTMLElement>(`[data-move="${refocus.current}"]`) ?? board.current;
    target?.focus();
  });

  /** A move that needs no reason: shown at once, and put back if the server refuses it. */
  function moveNow(card: BoardCard, stageId: string) {
    const name = stageName(stageId, card.setupVersion);
    setProblem(null);
    start(async () => {
      moveOptimistically({ id: card.id, stageId });
      try {
        const result = await moveAction(card.id, { kind: "stage", stageId, fromStageId: card.stageId, reason: "" });
        if (result?.ok) {
          announceSaved(`Moved ${card.name} to ${name}`);
          return;
        }
        setProblem(`${card.name} wasn't moved. ${result?.error.fields?.reason ? "This move needs a reason: use Move on their card." : (result?.error.message ?? "")}`);
      } catch {
        setProblem(`${CONNECTION} Check where ${card.name} is before moving them again.`);
      }
      router.refresh();
    });
  }

  function ask(card: BoardCard, move: Move) {
    saved.current = false;
    refocus.current = card.id;
    setProblem(null);
    setAsking({ candidate: candidateOf(card), move });
  }

  function stageMove(card: BoardCard, stageId: string, forward: boolean): Move {
    const name = stageName(stageId, card.setupVersion);
    return { ...moves(candidateOf(card)).stage({ id: stageId, name } as Parameters<ReturnType<typeof moves>["stage"]>[0], forward), fromStageId: card.stageId, done: `Moved ${card.name} to ${name}` };
  }

  const forwardFor = (card: BoardCard, stageId: string) => {
    const own = versionStages[card.setupVersion] ?? [];
    const from = own.findIndex((s) => s.id === card.stageId);
    return from >= 0 && own.findIndex((s) => s.id === stageId) > from;
  };
  const canDrop = (card: BoardCard, target: string) =>
    target === DECLINE || target === HIRE || (target !== card.stageId && (versionStages[card.setupVersion] ?? []).some((s) => s.id === target));

  function drop(card: BoardCard, target: string) {
    if (target === card.stageId) return;
    if (!canDrop(card, target)) {
      setProblem(`${card.name} is on setup version ${card.setupVersion}, which doesn't have that stage.`);
      return;
    }
    if (target === HIRE) {
      refocus.current = card.id;
      setHiring(candidateOf(card));
    } else if (target === DECLINE) ask(card, moves(candidateOf(card)).decline);
    else if (forwardFor(card, target)) moveNow(card, target);
    else {
      setPreview({ id: card.id, stageId: target, basis: cards });
      ask(card, stageMove(card, target, false));
    }
  }

  function pointerDown(event: React.PointerEvent, card: BoardCard) {
    if (!card.movable || event.pointerType !== "mouse" || event.button !== 0) return;
    if ((event.target as Element).closest("button")) return;
    const from = { x: event.clientX, y: event.clientY };
    let dragging = false;
    const targetAt = (x: number, y: number) => {
      const key = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]")?.dataset.drop;
      return key && canDrop(card, key) ? key : null;
    };
    const move = (e: PointerEvent) => {
      if (!dragging && Math.hypot(e.clientX - from.x, e.clientY - from.y) < DRAG_AFTER_PX) return;
      dragging = true;
      setDrag({ id: card.id, x: e.clientX, y: e.clientY, over: targetAt(e.clientX, e.clientY) });
      // Near either edge the board scrolls, so a far column can be reached.
      const box = board.current?.getBoundingClientRect();
      if (box && e.clientX > box.right - 48) board.current!.scrollLeft += 16;
      else if (box && e.clientX < box.left + 48) board.current!.scrollLeft -= 16;
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", key);
      stopDrag.current = null;
      setDrag(null);
    };
    // The click that follows a drag must not open the profile.
    const swallowClick = () => {
      const swallow = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    };
    const up = (e: PointerEvent) => {
      const target = dragging ? targetAt(e.clientX, e.clientY) : null;
      if (dragging) swallowClick();
      stop();
      if (target) drop(card, target);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // The button is still down: swallow the click its release makes.
      window.addEventListener("pointerup", swallowClick, { once: true });
      stop();
    };
    stopDrag.current?.();
    stopDrag.current = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", key);
  }

  const dragged = drag ? shown.find((c) => c.id === drag.id) : undefined;
  const menuCard = shown.find((c) => c.id === menuFor);
  const zone = (key: string, label: string) => (
    <div
      data-drop={key}
      className={`rounded-(--radius) border-2 border-dashed px-6 py-3 text-sm font-semibold ${drag?.over === key ? "border-brand bg-accent-soft text-accent-soft-text" : "border-border-strong text-text"}`}
    >
      {label}
    </div>
  );

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {problem ? (
        <div data-testid="board-problem">
          <ErrorBox>{problem}</ErrorBox>
        </div>
      ) : null}
      <div
        ref={board}
        role="group"
        aria-label={`Board for ${roleTitle}`}
        tabIndex={-1}
        onKeyDownCapture={() => (refocus.current = null)}
        onPointerDownCapture={() => (refocus.current = null)}
        className="-mx-1 flex min-w-0 items-stretch gap-3 overflow-x-auto px-1 pb-3 max-[759px]:snap-x max-[759px]:snap-mandatory max-[759px]:scroll-px-1"
        data-testid="stage-board"
      >
        {columns.map((column) => {
          const here = shown.filter((c) => c.stageId === column.id);
          const over = drag?.over === column.id;
          return (
            <section
              key={column.id}
              data-drop={column.id}
              data-testid="board-column"
              aria-label={`${column.name}, ${here.length}`}
              className={`flex w-60 shrink-0 flex-col gap-2 rounded-(--radius-lg) border p-2 max-[759px]:w-[82%] max-[759px]:snap-start ${over ? "border-brand bg-accent-soft" : "border-transparent bg-surface-sunken"}`}
            >
              <h2 className="flex items-center justify-between gap-2 px-1 py-0.5 text-[13px] font-semibold">
                <span className="min-w-0 truncate">{column.name}</span>
                <span className={chipClass("neutral")} data-testid="board-count">
                  {here.length}
                </span>
              </h2>
              {here.length === 0 ? <p className="m-0 px-1 pb-2 text-[13px] text-text-muted">No one here</p> : null}
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {here.map((c) => (
                  <li
                    key={c.id}
                    data-testid="board-card"
                    onPointerDown={(e) => pointerDown(e, c)}
                    onDragStart={(e) => e.preventDefault()}
                    className={`relative flex flex-col gap-1.5 rounded-(--radius) border border-border bg-surface p-2.5 text-sm shadow-card select-none ${c.movable ? "cursor-grab" : ""} ${drag?.id === c.id ? "opacity-40" : ""} ${c.outcome ? "text-text-muted" : ""}`}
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
                      <span className="text-xs text-text-muted tabular-nums">
                        {c.contact ? <>Last contact {c.contact}</> : null}
                      </span>
                      {c.movable ? (
                        <button
                          type="button"
                          className={`${button({ variant: "ghost", size: "sm" })} relative z-10`}
                          aria-label={`Move ${c.name}`}
                          aria-haspopup="dialog"
                          data-move={c.id}
                          onClick={() => {
                            refocus.current = c.id;
                            setMenuFor(c.id);
                          }}
                        >
                          Move
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {drag && dragged ? (
        <>
          <div className="pointer-events-none fixed z-50 flex w-56 items-center gap-2 rounded-(--radius) border border-brand bg-surface p-2.5 text-sm font-semibold shadow-pop" style={{ left: drag.x + 8, top: drag.y + 8 }}>
            <Avatar name={dragged.name} id={dragged.id} size={28} />
            {dragged.name}
          </div>
          <div className="fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
            <div className="flex gap-3 rounded-(--radius-lg) border border-border bg-surface p-3 shadow-pop" data-testid="board-end-targets">
              {zone(DECLINE, "Decline…")}
              {zone(HIRE, "Record hire…")}
            </div>
          </div>
        </>
      ) : null}

      {menuCard ? (
        <Dialog open onClose={() => setMenuFor(null)} title={`Move ${menuCard.name}`} testId="board-move-menu">
          <div className="flex flex-col gap-1">
            {(versionStages[menuCard.setupVersion] ?? []).map((s) => (
              <button
                key={s.id}
                type="button"
                className={`${menuItem} disabled:cursor-default disabled:text-text-muted`}
                disabled={s.id === menuCard.stageId}
                onClick={() => {
                  setMenuFor(null);
                  ask(menuCard, stageMove(menuCard, s.id, forwardFor(menuCard, s.id)));
                }}
              >
                {stageName(s.id, menuCard.setupVersion)}
                {s.id === menuCard.stageId ? " · current" : ""}
              </button>
            ))}
            <hr className="my-1 border-divider" />
            <button type="button" className={menuItem} onClick={() => (setMenuFor(null), ask(menuCard, moves(candidateOf(menuCard)).decline))}>
              Decline…
            </button>
            <button type="button" className={menuItem} onClick={() => (setMenuFor(null), ask(menuCard, moves(candidateOf(menuCard)).withdrew))}>
              Withdrew…
            </button>
            <button type="button" className={menuItem} onClick={() => (setMenuFor(null), setHiring(candidateOf(menuCard)))}>
              Record hire…
            </button>
            {menuCard.setupVersion < currentVersion ? (
              <p className="m-0 px-3 pt-1.5 text-xs font-semibold text-text-muted">On setup version {menuCard.setupVersion}. Stages added later aren&apos;t available.</p>
            ) : null}
            <div className="mt-2 flex justify-end">
              <button type="button" className={textButton} onClick={() => setMenuFor(null)}>
                Cancel
              </button>
            </div>
          </div>
        </Dialog>
      ) : null}

      {asking ? (
        <ReasonDialog
          key={`${asking.candidate.applicationId}:${asking.move.kind}:${asking.move.stageId ?? ""}`}
          move={asking.move}
          candidate={asking.candidate}
          onMoved={() => (saved.current = true)}
          onClose={() => {
            setAsking(null);
            // Cancelled or refused: the card goes back, and the board shows where they really are.
            if (!saved.current) {
              setPreview(null);
              router.refresh();
            }
          }}
        />
      ) : null}
      {hiring ? <HiredDialog open candidate={hiring} onClose={() => setHiring(null)} /> : null}
    </div>
  );
}
