"use client";

import { useState } from "react";
import { Callout } from "@/app/ui/callout";
import { chipClass } from "@/app/ui/chip";
import { ExternalLink, FileText } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import type { ItemView } from "@/src/access/communications";
import type { DesignCard as Card } from "@/src/access/communications-design";
import { DESIGN_STATE_NAMES, DESIGN_STATES, type DesignState } from "@/src/communications/design";
import { monthDay } from "@/src/communications/days";
import type { PlaceIcon } from "@/src/communications/model";
import { ErrorBox } from "../../roles/ui";
import { setDesignPlacesAction, setDesignStateAction } from "../actions";
import { useSave } from "../use-save";

/** The button that moves the work on, by where it is. */
const NEXT: Partial<Record<DesignState, { label: string; to: DesignState }>> = {
  to_send: { label: "I’ve sent it", to: "with_design" },
  with_design: { label: "A draft came back", to: "draft_back" },
  draft_back: { label: "Approve it", to: "approved" },
};
const BACK: Partial<Record<DesignState, { label: string; to: DesignState }>> = {
  with_design: { label: "It wasn’t sent after all", to: "to_send" },
  draft_back: { label: "Needs changes: back to them", to: "with_design" },
  approved: { label: "Not approved yet", to: "draft_back" },
};

/** Most likely to need drawing, ticked when design work is added. */
const DRAWN: PlaceIcon[] = ["monitor", "share", "printer"];

export function DesignCard({ view, card }: { view: ItemView; card: Card | null }) {
  const [choosing, setChoosing] = useState(false);
  const { save, pending, error } = useSave();
  const { item, itemPlaces, places } = view;
  const rules = itemPlaces.map((p) => places.find((x) => x.id === p.placeId)!);

  return (
    <section aria-labelledby="design-title" className="flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card" data-testid="design-card">
      <h2 id="design-title" className="m-0 text-base">
        Design
      </h2>
      {choosing ? (
        <Pieces
          itemId={item.id}
          rules={rules.map((r) => ({ id: r.id, name: r.name, on: card ? card.placeIds.includes(r.id) : DRAWN.includes(r.icon) }))}
          existing={card !== null}
          done={() => setChoosing(false)}
        />
      ) : card ? (
        <>
          <ol className="m-0 grid list-none grid-cols-4 gap-1.5 p-0" aria-label="Where the design is">
            {DESIGN_STATES.map((s, i) => {
              const at = DESIGN_STATES.indexOf(card.state);
              const tone = i < at || card.state === "approved" ? "border-success-text text-success-text" : i === at ? "border-accent text-accent" : "border-divider text-text-muted";
              return (
                <li key={s} aria-current={i === at ? "step" : undefined} className={`border-t-4 pt-1 text-xs font-semibold leading-tight ${tone}`}>
                  {DESIGN_STATE_NAMES[s]}
                </li>
              );
            })}
          </ol>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {card.sentOn ? <Row name="Sent">{monthDay(card.sentOn)}</Row> : <Row name="Send by">{monthDay(card.sendBy)}</Row>}
            <Row name="First draft">{monthDay(card.firstDraftOn)}</Row>
            <Row name="Final">{monthDay(card.finalOn)}</Row>
            <Row name="Pieces">{card.pieces.join(", ")}</Row>
          </dl>
          {card.late ? (
            <span className={`${chipClass("warning")} self-start`} data-testid="design-late">
              Design late
            </span>
          ) : null}
          {card.tooLate ? <TooLate card={card} /> : null}
          <div className="flex flex-wrap gap-2">
            <Link href={`/communications/${item.id}/brief`} className={`${button({ variant: "secondary" })} flex-1`}>
              <FileText size={16} />
              See the brief
            </Link>
            {card.designUrl ? (
              <a href={card.designUrl} target="_blank" rel="noopener" className={`${button({ variant: "secondary" })} flex-1`}>
                <ExternalLink size={16} />
                Design site<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
          </div>
          {NEXT[card.state] ? (
            <button type="button" disabled={pending} className={`${button()} min-h-11 text-base`} onClick={() => save(() => setDesignStateAction(item.id, card.version, NEXT[card.state]!.to), "Saved")}>
              {NEXT[card.state]!.label}
            </button>
          ) : (
            <p className="m-0 text-sm text-text-muted">Approved. Each place is back to do until it goes out.</p>
          )}
          <div className="flex flex-wrap gap-x-2">
            {BACK[card.state] ? (
              <button type="button" disabled={pending} className={button({ variant: "ghost", size: "sm" })} onClick={() => save(() => setDesignStateAction(item.id, card.version, BACK[card.state]!.to), "Saved")}>
                {BACK[card.state]!.label}
              </button>
            ) : null}
            <button type="button" className={button({ variant: "ghost", size: "sm" })} onClick={() => setChoosing(true)}>
              Change pieces
            </button>
          </div>
          <p className="m-0 text-xs text-text-muted">Nothing is sent from here. Copy the brief into their form yourself.</p>
        </>
      ) : (
        <>
          <p className="m-0 text-sm text-text-muted">{rules.length === 0 ? "Add a place first, then say which need design." : "If any of this needs design, make one brief for all of it."}</p>
          {rules.length > 0 ? (
            <button type="button" className={button({ variant: "secondary" })} onClick={() => setChoosing(true)}>
              This needs design
            </button>
          ) : null}
        </>
      )}
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
    </section>
  );
}

function Row({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-text-muted">{name}</dt>
      <dd className="m-0 font-semibold">{children}</dd>
    </>
  );
}

export function TooLate({ card }: { card: Card }) {
  return (
    <Callout tone="warning" title="Too late for the usual dates">
      If it goes today, a first draft could be back {monthDay(card.firstDraftOn)} and the final {monthDay(card.finalOn)}.
      {card.finalOn >= card.firstOut ? ` The first piece goes out ${monthDay(card.firstOut)}.` : ""}
    </Callout>
  );
}

function Pieces({ itemId, rules, existing, done }: { itemId: string; rules: { id: string; name: string; on: boolean }[]; existing: boolean; done: () => void }) {
  const [picked, setChosen] = useState(rules.filter((r) => r.on).map((r) => r.id));
  // A place taken off the item while this is open is no longer shown, so it is not sent either.
  const chosen = picked.filter((id) => rules.some((r) => r.id === id));
  const { save, pending, error } = useSave();
  const removing = existing && chosen.length === 0;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => setDesignPlacesAction(itemId, chosen), "Saved", done);
      }}
    >
      <fieldset className="m-0 flex flex-col border-0 p-0">
        <legend className="mb-1 text-sm font-semibold">Which places need design?</legend>
        {rules.map((r) => (
          <label key={r.id} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={chosen.includes(r.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, r.id] : chosen.filter((x) => x !== r.id))} />
            {r.name}
          </label>
        ))}
      </fieldset>
      {removing ? <p className="m-0 text-sm font-semibold text-danger-text">With none ticked, the design work and what you typed in its brief are removed.</p> : null}
      {error ? <ErrorBox>{error.fields.places ?? error.message}</ErrorBox> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending || (!existing && chosen.length === 0)} className={button({ variant: removing ? "danger" : "primary" })}>
          {removing ? "Remove design work" : existing ? "Save" : "Make the brief"}
        </button>
        <button type="button" disabled={pending} className={button({ variant: "secondary" })} onClick={done}>
          Cancel
        </button>
      </div>
    </form>
  );
}
