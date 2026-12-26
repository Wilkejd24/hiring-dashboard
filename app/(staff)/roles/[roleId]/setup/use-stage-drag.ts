/** Reordering stages by dragging a row's handle, with the page's look while the drag runs. */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { Stage } from "@/data/hiring/setup-definition";
import { moveStage } from "@/data/hiring/setup-text";

/** A drag in progress: the dragged stage, the order at drag start, the order now, and how to stop listening. */
type Drag = { id: string; start: Stage[]; order: Stage[]; stop: () => void };

/**
 * While dragging: the grabbing hand over the whole page (`html.stage-dragging` in
 * controls.css), and no scroll anchoring
 * (on a scrolled page the browser would shift the page as rows swap, and the row
 * would run past the pointer). Returns the undo.
 */
function dragPageStyles(): () => void {
  const html = document.documentElement;
  const before = html.style.overflowAnchor;
  html.classList.add("stage-dragging");
  html.style.overflowAnchor = "none";
  return () => {
    html.classList.remove("stage-dragging");
    html.style.overflowAnchor = before;
  };
}

function sameOrder(a: Stage[], b: Stage[]) {
  return a.length === b.length && a.every((s, i) => s.id === b[i].id);
}

export function useStageDrag({
  list,
  stages,
  setStages,
  pending,
  change,
}: {
  list: RefObject<HTMLOListElement | null>;
  stages: Stage[];
  setStages: (next: Stage[]) => void;
  pending: boolean;
  /** Commits a finished drag, exactly like the up and down buttons. */
  change: (next: Stage[]) => void;
}) {
  const drag = useRef<Drag | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // A drag still running at unmount stops listening.
  useEffect(() => () => drag.current?.stop(), []);

  /**
   * REQ-01: drag a stage by its handle (pointer events: mouse, pen and touch; no
   * library). The row follows the pointer; releasing commits through change(),
   * exactly like ↑/↓. Esc or a cancelled pointer restores the order at drag start.
   * Move, up and cancel are heard on the window: a reordered row can lose pointer capture.
   */
  function startDrag(e: ReactPointerEvent<HTMLSpanElement>, stage: Stage) {
    if (e.button !== 0 || pending || drag.current) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture is a nicety; the window listeners below do the work.
    }
    const pointerId = e.pointerId;

    const onMove = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || ev.pointerId !== pointerId) return;
      // Measure the row itself, not its <li>: a remove error under a row would make the swap late.
      const rows = Array.from(list.current?.querySelectorAll('[data-testid="stage-row"]') ?? []);
      const from = d.order.findIndex((s) => s.id === d.id);
      // The first row whose vertical midpoint is below the pointer; else the last place.
      const above = rows.findIndex((row) => {
        const r = row.getBoundingClientRect();
        return ev.clientY < r.top + r.height / 2;
      });
      const to = above === -1 ? d.order.length - 1 : above > from ? above - 1 : above;
      if (to === from) return;
      const next = moveStage(d.order, from, to);
      d.order = next;
      // Render now, so the next move measures the rows in their new places.
      flushSync(() => setStages(next));
    };
    const onUp = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || ev.pointerId !== pointerId) return;
      d.stop();
      if (!sameOrder(d.start, d.order)) change(d.order);
    };
    const cancel = () => {
      const d = drag.current;
      if (!d) return;
      d.stop();
      setStages(d.start);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) cancel();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      cancel();
    };
    const restorePage = dragPageStyles();
    const stop = () => {
      restorePage();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      drag.current = null;
      setDraggingId(null);
    };

    drag.current = { id: stage.id, start: stages, order: stages, stop };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    setDraggingId(stage.id);
  }

  return { draggingId, startDrag };
}
