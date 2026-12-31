"use client";

import { useState } from "react";
import { Lightbulb, Paperclip, Plus, Printer } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { SPOTS, type Spot } from "@/data/communications/attachment-kinds";
import { SPOT_NAMES, type ShownAttachment } from "@/data/communications/attachment-model";
import { AddPanel } from "./add-panel";
import { AttachmentRow } from "./attachment-row";

const LOOK = {
  inspiration: { Icon: Lightbulb, add: "Add inspiration" },
  extra: { Icon: Paperclip, add: "Add an attachment" },
  print: { Icon: Printer, add: "Add the file to print" },
};

/** Story 22.13: the lists on a request. `design` and `print`: asked for, so their own spot has a place. */
export function AttachmentLists({ requestId, items, canAttach, design, print }: { requestId: string; items: ShownAttachment[]; canAttach: boolean; design: boolean; print: boolean }) {
  return SPOTS.map((spot) => {
    const mine = items.filter((a) => a.spot === spot);
    const offered = canAttach && (spot === "extra" || (spot === "print" ? print : design));
    return mine.length > 0 || offered ? <SpotList key={spot} requestId={requestId} spot={spot} items={mine} offered={offered} /> : null;
  });
}

function SpotList({ requestId, spot, items, offered }: { requestId: string; spot: Spot; items: ShownAttachment[]; offered: boolean }) {
  const [adding, setAdding] = useState(false);
  const { Icon, add } = LOOK[spot];
  return (
    <section aria-labelledby={`list-${spot}`} className="rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid={`list-${spot}`}>
      <h2 id={`list-${spot}`} className="m-0 flex items-center gap-2 px-4 py-3 text-base">
        <Icon size={18} className="shrink-0 text-accent" />
        {SPOT_NAMES[spot]}
      </h2>
      {items.length > 0 ? (
        <ul className="m-0 list-none divide-y divide-divider border-t border-divider p-0">
          {items.map((a) => (
            <AttachmentRow key={a.id} item={a} />
          ))}
        </ul>
      ) : null}
      {offered ? (
        <div className="border-t border-divider p-3">
          {adding ? (
            <AddPanel requestId={requestId} spot={spot} close={() => setAdding(false)} />
          ) : (
            <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} onClick={() => setAdding(true)}>
              <Plus size={16} />
              {add}
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}
