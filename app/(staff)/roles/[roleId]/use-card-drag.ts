"use client";

// Follows a card being dragged across the stage board.

import { useEffect, useRef, useState } from "react";
import type { BoardCard } from "./board-types";

const DRAG_AFTER_PX = 6;

/** Dragging a card with a mouse or trackpad: where it is, what it is over, and dropping it there. */
export function useCardDrag(board: React.RefObject<HTMLDivElement | null>) {
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; over: string | null } | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);

  useEffect(() => () => stopDrag.current?.(), []);

  function pointerDown(
    event: React.PointerEvent,
    card: BoardCard,
    canDrop: (card: BoardCard, target: string) => boolean,
    drop: (card: BoardCard, target: string) => void,
  ) {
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

  return { drag, pointerDown };
}
