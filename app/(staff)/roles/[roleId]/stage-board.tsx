"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "@/app/ui/link";
import { Avatar } from "@/app/ui/avatar";
import { chipClass } from "@/app/ui/chip";
import type { ApplicationOutcome, ApplicationRating } from "@/src/hiring/model";
import { NeedsYouChip, OutcomeBadge, RatingBadge } from "../badges";
import { moveAction } from "../move-actions";
import { announceSaved, ErrorBox } from "../ui";
import { HiredDialog } from "./applications/[applicationId]/hired-dialog";
import { moves, type Candidate, type Move } from "./applications/[applicationId]/move-wording";
import { ReasonDialog } from "./applications/[applicationId]/reason-dialog";
import { MoveToDialog, stageMove } from "./move-to-dialog";
import { CandidateActions, useRowActions, type RowPerson } from "./row-actions";
import { ColumnMenu, StageDialogs, StageNotice, useStageChanges, type StageDialog } from "./stage-tools";
import { Plus } from "@/app/ui/icons";
import { button } from "@/app/ui/styles";
import { MAX_STAGES } from "@/src/hiring/setup-text";

/**
 * Story 17.1: the role's candidates as one column per stage. A card moves by
 * dragging it (mouse or trackpad) or from "Move to stage" in its ⋯ menu; both use
 * the same server action and dialogs as the profile's Move menu. Touch never drags, so
 * scrolling a phone can't move anyone.
 */

export type BoardColumn = { id: string; name: string };

export type BoardCard = {
  id: string;
  name: string;
  href: string;
  stageId: string;
  rating: ApplicationRating | null;
  outcome: ApplicationOutcome | null;
  /** Story 17.3: its ⋯ menu. */
  person: RowPerson;
  /** Ended and archived candidates don't move. */
  movable: boolean;
  notOpened: boolean;
  needs: string[];
  /** The list's last-contact cell, rendered by the server. */
  contact: React.ReactNode;
};

const CONNECTION = "Couldn't reach the dashboard.";
const DRAG_AFTER_PX = 6;
const DECLINE = "decline";
const HIRE = "hire";
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export function StageBoard({
  roleTitle,
  columns,
  stages,
  cards,
  tools,
}: {
  roleTitle: string;
  /** The role's stages, then any removed one still shown because someone is in it. */
  columns: BoardColumn[];
  stages: BoardColumn[];
  cards: BoardCard[];
  /** Story 17.4: given when the user may change stages here, with the open counts by stage. */
  tools?: { roleId: string; open: Record<string, number>; archived: Record<string, number> };
}) {
  const router = useRouter();
  const openRow = useRowActions();
  const [, start] = useTransition();
  const stageChanges = useStageChanges(tools?.roleId ?? "");
  const [stageDialog, setStageDialog] = useState<StageDialog | null>(null);
  const stageFocus = useRef<string | null>(null);
  const list = tools ? { roleId: tools.roleId, stages, open: tools.open, archived: tools.archived } : null;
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
  const stageName = (stageId: string) => columns.find((c) => c.id === stageId)?.name ?? "that stage";
  const candidateOf = (c: BoardCard): Candidate => ({ applicationId: c.id, name: c.name, firstName: firstName(c.name), stageText: stageName(c.stageId) });

  useEffect(() => () => stopDrag.current?.(), []);

  // A moved card is drawn again in its new column; put the focus back on its ⋯ button.
  useEffect(() => {
    if (!refocus.current || asking || hiring || menuFor) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    const target = board.current?.querySelector<HTMLElement>(`[data-row-actions="${refocus.current}"]`) ?? board.current;
    target?.focus();
  });

  // A reordered column is moved in the page, which drops focus: put it back on its ⋯ button.
  useEffect(() => {
    if (!stageFocus.current || stageChanges.pending || stageDialog) return;
    const target = board.current?.querySelector<HTMLElement>(`[data-stage-menu="${stageFocus.current}"]`);
    stageFocus.current = null;
    if (document.activeElement === document.body) target?.focus({ preventScroll: true });
  });

  function chooseStageItem(stage: BoardColumn, item: "rename" | "add" | "left" | "right" | "remove") {
    if (stageChanges.pending) return;
    refocus.current = null;
    stageChanges.clear();
    stageFocus.current = stage.id;
    if (item === "left" || item === "right") stageChanges.move(stage, item === "left" ? -1 : 1);
    else if (item === "add") setStageDialog({ kind: "add", afterStageId: stage.id });
    else setStageDialog({ kind: item, stageId: stage.id });
  }

  /** A move that needs no reason: shown at once, and put back if the server refuses it. */
  function moveNow(card: BoardCard, stageId: string) {
    const name = stageName(stageId);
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

  const moveTo = (card: BoardCard, stageId: string) => stageMove(candidateOf(card), stages, card.stageId, { id: stageId, name: stageName(stageId) });
  const forwardFor = (card: BoardCard, stageId: string) => moveTo(card, stageId).optionalReason === true;
  const canDrop = (card: BoardCard, target: string) =>
    target === DECLINE || target === HIRE || (target !== card.stageId && stages.some((s) => s.id === target));

  function drop(card: BoardCard, target: string) {
    if (target === card.stageId) return;
    // A removed stage's column takes no one.
    if (!canDrop(card, target)) return;
    if (target === HIRE) {
      refocus.current = card.id;
      setHiring(candidateOf(card));
    } else if (target === DECLINE) openRow(card.person, "decline");
    else if (forwardFor(card, target)) moveNow(card, target);
    else {
      setPreview({ id: card.id, stageId: target, basis: cards });
      ask(card, moveTo(card, target));
    }
  }

  function pointerDown(event: React.PointerEvent, card: BoardCard) {
    // The ⋯ menu is drawn outside the card, but React still sends its events through it.
    if (!event.currentTarget.contains(event.target as Node)) return;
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
          const at = stages.findIndex((s) => s.id === column.id);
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
              <div className="flex items-center gap-1">
                <h2 className="flex min-w-0 flex-1 items-center justify-between gap-2 px-1 py-0.5 text-[13px] font-semibold">
                  <span className="min-w-0 truncate">{column.name}</span>
                  <span className={chipClass("neutral")} data-testid="board-count">
                    {here.length}
                  </span>
                </h2>
                {tools && at >= 0 ? <ColumnMenu stage={column} index={at} total={stages.length} onChoose={(item) => chooseStageItem(column, item)} /> : null}
              </div>
              {here.length === 0 ? <p className="m-0 px-1 pb-2 text-[13px] font-semibold text-text-muted">No one here</p> : null}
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
                      <span className="text-xs font-semibold text-text-muted tabular-nums">
                        {c.contact ? <>Last contact {c.contact}</> : null}
                      </span>
                      <CandidateActions
                        person={c.person}
                        onChoose={(action) => {
                          if (action !== "move") return false;
                          refocus.current = c.id;
                          setMenuFor(c.id);
                          return true;
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {tools ? (
          <div className="flex shrink-0 flex-col items-start max-[759px]:snap-start">
            <button
              type="button"
              data-testid="add-stage"
              className={button({ variant: "secondary" })}
              disabled={stages.length >= MAX_STAGES}
              title={stages.length >= MAX_STAGES ? `A role can have at most ${MAX_STAGES} stages.` : undefined}
              onClick={() => {
                stageChanges.clear();
                stageFocus.current = null;
                setStageDialog({ kind: "add" });
              }}
            >
              <Plus size={16} />
              Add stage
            </button>
          </div>
        ) : null}
      </div>

      {list ? (
        <>
          {stageChanges.error && !stageDialog ? <ErrorBox>{stageChanges.error}</ErrorBox> : null}
          <StageDialogs
            list={list}
            changes={stageChanges}
            open={stageDialog}
            onClose={() => {
              const back = stageDialog && stageDialog.kind !== "add" ? `[data-stage-menu="${stageDialog.stageId}"]` : '[data-testid="add-stage"]';
              setStageDialog(null);
              requestAnimationFrame(() => {
                if (document.activeElement === document.body) document.querySelector<HTMLElement>(back)?.focus({ preventScroll: true });
              });
            }}
          />
          <StageNotice changes={stageChanges} floating />
        </>
      ) : null}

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
        <MoveToDialog
          name={menuCard.name}
          stages={stages}
          currentStageId={menuCard.stageId}
          onStage={(to) => {
            setMenuFor(null);
            ask(menuCard, moveTo(menuCard, to.id));
          }}
          onDecline={() => (setMenuFor(null), openRow(menuCard.person, "decline"))}
          onWithdrew={() => (setMenuFor(null), ask(menuCard, moves(candidateOf(menuCard)).withdrew))}
          onHire={() => (setMenuFor(null), setHiring(candidateOf(menuCard)))}
          onClose={() => setMenuFor(null)}
        />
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
