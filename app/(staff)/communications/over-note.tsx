"use client";

import { useState } from "react";
import { OverControls, type MoveOption } from "./over-controls";

/** Too much in one place for the week: says so, and lets a person choose what moves (story 22.10). */
export function OverNote({ words, items }: { words: string; items: { dateId: string; day: string; title: string; options: MoveOption[] }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-divider bg-warning-bg text-warning-text" data-testid="over">
      <div className="flex items-center justify-between gap-3 px-4 py-1">
        <span className="text-sm font-semibold">{words}</span>
        <button type="button" className="min-h-11 shrink-0 cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-warning-text underline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Close" : "Move one"}
        </button>
      </div>
      {open ? (
        <ul className="m-0 list-none divide-y divide-divider border-t border-divider bg-surface p-0 text-text">
          {items.map((i) => (
            <li key={i.dateId} className="flex flex-col gap-2 px-4 py-3">
              <span className="font-semibold">{i.title}</span>
              <OverControls {...i} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
