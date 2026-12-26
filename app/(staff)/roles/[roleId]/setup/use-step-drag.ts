/** Reordering the candidate step cards by dragging a card's handle. */
import { useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { CandidateStep } from "@/data/hiring/setup-definition";
import { moveStage } from "@/data/hiring/setup-text";

export function useStepDrag({
  list,
  steps,
  setSteps,
  pending,
  touch,
}: {
  list: RefObject<HTMLOListElement | null>;
  steps: CandidateStep[];
  setSteps: (next: CandidateStep[]) => void;
  pending: boolean;
  touch: (structural?: boolean) => void;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);

  /** Drag a step card by its handle, as in the stage editor: the card follows the pointer; Esc restores. */
  function startDrag(e: ReactPointerEvent<HTMLSpanElement>, step: CandidateStep) {
    if (e.button !== 0 || pending || draggingId) return;
    e.preventDefault();
    const pointerId = e.pointerId;
    const start = steps;
    let order = steps;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const rows = Array.from(list.current?.querySelectorAll('[data-testid="step-card"]') ?? []);
      const from = order.findIndex((s) => s.id === step.id);
      const above = rows.findIndex((row) => {
        const r = row.getBoundingClientRect();
        return ev.clientY < r.top + r.height / 2;
      });
      const to = above === -1 ? order.length - 1 : above > from ? above - 1 : above;
      if (to === from) return;
      order = moveStage(order, from, to);
      const next = order;
      flushSync(() => setSteps(next));
    };
    const stop = () => {
      document.documentElement.classList.remove("stage-dragging");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      setDraggingId(null);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      stop();
      touch(true);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      stop();
      setSteps(start);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      stop();
      setSteps(start);
    };
    document.documentElement.classList.add("stage-dragging");
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    setDraggingId(step.id);
  }

  return { draggingId, startDrag };
}
