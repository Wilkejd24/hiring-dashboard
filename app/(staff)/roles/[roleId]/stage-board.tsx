"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { chipClass } from "@/components/display/chip";
import { moveAction } from "../move-actions";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { HiredDialog } from "./applications/[applicationId]/hired-dialog";
import { moves, type Candidate, type Move } from "./applications/[applicationId]/move-wording";
import { ReasonDialog } from "./applications/[applicationId]/reason-dialog";
import { MoveToDialog, stageMove } from "./move-to-dialog";
import { useRowActions } from "./row-actions";
import { CandidateCard } from "./board-card";
import { DECLINE, DragOverlay, HIRE } from "./drag-overlay";
import { useCardDrag } from "./use-card-drag";
import type { BoardCard, BoardColumn } from "./board-types";
import { ColumnMenu } from "./column-menu";
import { StageDialogs, type StageDialog } from "./stage-dialogs";
import { StageNotice } from "./stage-notice";
import { useStageChanges } from "./use-stage-changes";
import { Plus } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { MAX_STAGES } from "@/data/hiring/setup-text";

/**
 * Story 17.1: the role's candidates as one column per stage. A card moves by
 * dragging it (mouse or trackpad) or from "Move to stage" in its ⋯ menu; both use
 * the same server action and dialogs as the profile's Move menu. Touch never drags, so
 * scrolling a phone can't move anyone.
 */

const CONNECTION = "Couldn't reach the dashboard.";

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
  const saved = useRef(false);
  const refocus = useRef<string | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const { drag, pointerDown } = useCardDrag(board);

  const shown = preview && preview.basis === cards ? optimistic.map((c) => (c.id === preview.id ? { ...c, stageId: preview.stageId } : c)) : optimistic;
  const stageName = (stageId: string) => columns.find((c) => c.id === stageId)?.name ?? "that stage";
  const candidateOf = (c: BoardCard): Candidate => ({ applicationId: c.id, name: c.name, firstName: firstName(c.name), stageText: stageName(c.stageId) });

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

  const dragged = drag ? shown.find((c) => c.id === drag.id) : undefined;
  const menuCard = shown.find((c) => c.id === menuFor);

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
                  <CandidateCard
                    key={c.id}
                    card={c}
                    dragged={drag?.id === c.id}
                    onPointerDown={(e) => pointerDown(e, c, canDrop, drop)}
                    onMove={() => {
                      refocus.current = c.id;
                      setMenuFor(c.id);
                    }}
                  />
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

      {drag && dragged ? <DragOverlay drag={drag} dragged={dragged} /> : null}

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
