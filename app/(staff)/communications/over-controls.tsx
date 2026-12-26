"use client";

import { useState } from "react";
import { button } from "@/components/controls/styles";
import { ErrorBox } from "@/components/forms/form-messages";
import { moveDayAction, takeOffAction } from "./actions";
import { useSave } from "@/components/forms/use-save";

export type MoveOption = { day: string; label: string; line: string };

/** For an item in a place that is over its spots: move it to another week, or take it off. A person chooses. */
export function OverControls({ dateId, day, title, options }: { dateId: string; day: string; title: string; options: MoveOption[] }) {
  const [open, setOpen] = useState<"move" | "off" | null>(null);
  const { save, pending, error } = useSave();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button({ variant: "secondary", size: "sm" })} aria-expanded={open === "move"} onClick={() => setOpen(open === "move" ? null : "move")}>
          Move to another week<span className="sr-only">: {title}</span>
        </button>
        <button type="button" className={button({ variant: "ghost", size: "sm" })} aria-expanded={open === "off"} onClick={() => setOpen(open === "off" ? null : "off")}>
          Take off<span className="sr-only">: {title}</span>
        </button>
      </div>
      {open === "move" ? (
        options.length === 0 ? (
          <p className="text-[13px] text-text-muted">There is no other week it can go. Take it off, or open it and change its days.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={`Weeks for ${title}`}>
            {options.map((o) => (
              <li key={o.day}>
                <button type="button" disabled={pending} className={`${button({ variant: "secondary", size: "sm" })} w-full justify-between! gap-3`} onClick={() => save(() => moveDayAction(dateId, day, o.day), `Moved to ${o.label}`)}>
                  <span>{o.label}</span>
                  <span className="font-normal text-text-muted">{o.line}</span>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
      {open === "off" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-semibold">Take it off this week?</span>
          <button type="button" disabled={pending} className={button({ variant: "danger", size: "sm" })} onClick={() => save(() => takeOffAction(dateId, day), "Taken off")}>
            Yes, take off
          </button>
          <button type="button" disabled={pending} className={button({ variant: "secondary", size: "sm" })} onClick={() => setOpen(null)}>
            Keep
          </button>
        </div>
      ) : null}
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
    </div>
  );
}
