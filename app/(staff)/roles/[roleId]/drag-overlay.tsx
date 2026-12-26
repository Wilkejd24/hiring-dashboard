"use client";

// What the stage board shows only while a card is being dragged.

import { Avatar } from "@/components/display/avatar";
import type { BoardCard } from "./board-types";

export const DECLINE = "decline";
export const HIRE = "hire";

/** While a card is dragged: its name at the pointer, and the Decline and Record hire targets. */
export function DragOverlay({ drag, dragged }: { drag: { x: number; y: number; over: string | null }; dragged: BoardCard }) {
  const zone = (key: string, label: string) => (
    <div
      data-drop={key}
      className={`rounded-(--radius) border-2 border-dashed px-6 py-3 text-sm font-semibold ${drag?.over === key ? "border-brand bg-accent-soft text-accent-soft-text" : "border-border-strong text-text"}`}
    >
      {label}
    </div>
  );

  return (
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
  );
}
