"use client";

import { useState } from "react";
import { ChevronRight } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import type { MyTimeOff } from "@/data/access/time-off-views";
import { daysWords, rowWords } from "@/data/time-off/model";
import { useSave } from "@/components/forms/use-save";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { takeBackAskedAction } from "./actions";
import { cancelTimeOffAction } from "./change-actions";
import { AskSheet } from "./ask-sheet";
import { Problem } from "./problem";

const partLabel = { all: "", morning: "Morning", afternoon: "Afternoon" };

/** One stretch of one's own time off. One that waits, or has more to read, opens. */
export function OwnRow({ r, today, own, chip }: { r: MyTimeOff; today: string; /** The viewer is the approver. */ own: boolean; chip: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const { save, pending, error } = useSave();
  const more = r.state === "asked" || r.open || r.note !== "" || r.reason !== "";
  const line = [partLabel[r.part], r.line, r.instead && r.state === "asked" ? `instead of ${daysWords(r.instead, today)}` : ""].filter(Boolean).join(" · ");
  const words = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold break-words">{rowWords(r)}</span>
        {line ? <span className="block text-sm text-text-muted">{line}</span> : null}
      </span>
      {chip}
    </>
  );
  const row = "flex min-h-14 w-full items-center gap-3 px-5 py-2.5 text-left max-[759px]:px-4";
  const change = (
    <button
      type="button"
      className={`${button({ variant: "secondary" })} w-full`}
      onClick={() => {
        setOpen(false);
        setChanging(true);
      }}
    >
      Change the days
    </button>
  );
  return (
    <li data-testid="own-time-off">
      {more ? (
        <button type="button" className={`${row} hover:bg-surface-subtle`} onClick={() => setOpen(true)}>
          {words}
          <ChevronRight size={16} className="shrink-0 text-text-faint" />
        </button>
      ) : (
        <div className={row}>{words}</div>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={daysWords(r, today)} testId="own-time-off-sheet">
        <div className="flex flex-col gap-4">
          {r.state !== "yes" || r.by ? <p className="m-0 text-sm text-text-muted">{r.state !== "yes" ? r.line : r.added ? `${r.by} added this.` : `${r.by} said yes.`}</p> : null}
          {r.changeTo ? <p className="m-0 text-sm text-text-muted">You asked to change these to {daysWords(r.changeTo, today)}. It’s waiting for an answer.</p> : null}
          {r.reason ? <p className="m-0 break-words whitespace-pre-line">{r.by}: “{r.reason}”</p> : null}
          {r.note ? <p className="m-0 break-words whitespace-pre-line">Your note: “{r.note}”</p> : null}
          {error ? <Problem error={error} onReload={() => setOpen(false)} /> : null}
          {r.open ? (
            <div className="flex flex-col gap-2">
              {change}
              <button
                type="button"
                className={`${button({ variant: "secondary" })} w-full`}
                disabled={pending}
                onClick={() =>
                  save(() => cancelTimeOffAction(r.id, r.stamp), null, () => {
                    announceSaved("Cancelled");
                    setOpen(false);
                  })
                }
              >
                Cancel this time off
              </button>
              <p className="m-0 text-sm text-text-muted">
                If you cancel, it comes off Who’s off right away{r.by && !own ? ` and ${r.by} is told` : ""}.{r.changeTo ? " Your request for other days still waits." : ""}
              </p>
            </div>
          ) : null}
          {r.state === "asked" ? (
            <div className="flex flex-col gap-2">
              {change}
              <button
                type="button"
                className={`${button({ variant: "secondary" })} w-full`}
                disabled={pending}
                onClick={() =>
                  save(() => takeBackAskedAction(r.id, r.stamp), null, () => {
                    announceSaved("Taken back");
                    setOpen(false);
                  })
                }
              >
                Take it back
              </button>
            </div>
          ) : null}
        </div>
      </Dialog>
      <AskSheet open={changing} onClose={() => setChanging(false)} today={today} own={own} editing={r} />
    </li>
  );
}
