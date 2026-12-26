import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Callout } from "@/components/display/callout";
import { Chip } from "@/components/display/chip";
import Link from "@/components/controls/link";
import { button, link } from "@/components/controls/styles";
import { getItem } from "@/data/access/communications";
import { getItemDesign } from "@/data/access/communications-design";
import { longDay, monthDay } from "@/data/communications/days";
import { LEVEL_NAMES, type Level } from "@/data/communications/model";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { load } from "../load";
import { DesignLink } from "./design-link";
import { Places } from "./places";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Communications" };

/** Story 22.1: one item, where it is going, and who has each place. */
export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await load((actor) => getItem(actor, id));
  if (!found) return <Refused />;
  if (!found.data) notFound();
  const view = found.data;
  const design = view.canManage ? await load((actor) => getItemDesign(actor, id)) : null;
  const { item, canManage, missed } = view;
  const direct = item.level === null;
  const when = view.event ? `For ${view.event.name}, ${longDay(view.event.day)}` : direct ? (item.eventDate ? `For ${longDay(item.eventDate)}` : "") : item.eventDate ? [longDay(item.eventDate), item.eventTime].filter(Boolean).join(", ") : `Ongoing from ${monthDay(item.ongoingStart!)}, ${item.ongoingWeeks === 1 ? "1 week" : `${item.ongoingWeeks} weeks`}`;

  return (
    <section className={`mx-auto flex w-full flex-col gap-4 ${canManage ? "max-w-[1100px]" : "max-w-[860px]"}`}>
      <Link href="/communications/calendar" className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-accent">
        ‹ Calendar
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="break-words">{item.title}</h1>
          <p className="text-sm text-text-muted">
            {when ? `${when} · ` : ""}
            {item.owner} has it
          </p>
          {item.audience ? <p className="text-sm text-text-muted">For {item.audience}</p> : null}
          {view.askedBy ? (
            <p className="text-sm text-text-muted">
              {view.askedBy.mine ? "You asked for this" : `Asked for by ${view.askedBy.name}`} ·{" "}
              <Link href={`/communications/requests/${view.askedBy.requestId}`} className={link}>
                See the request
              </Link>
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {direct ? null : (
            <Chip>
              Level {item.level} · {LEVEL_NAMES[item.level as Level].name}
            </Chip>
          )}
          {canManage ? (
            <Link href={`/communications/${item.id}/edit`} className={button({ variant: "secondary" })}>
              Edit
            </Link>
          ) : null}
        </div>
      </header>

      {missed.length > 0 ? (
        <Callout tone="warning" title="Not everything fitted">
          {missed.join(" ")}
        </Callout>
      ) : null}

      {/* The design card stands beside the places on a wide screen and under them otherwise. */}
      <div className={canManage ? "grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_320px]" : ""}>
        <div className="flex min-w-0 flex-col gap-4">
          <h2 className="m-0">Where it’s going</h2>
          <Places view={view} />
          {canManage && !direct ? <p className="text-sm text-text-muted">Level {item.level} suggested these places and dates. Change anything that doesn’t fit.</p> : null}
        </div>
        {canManage && design ? <DesignLink itemId={item.id} design={design.data} /> : null}
      </div>

      {canManage && item.notes ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface px-4 py-3 shadow-card" data-testid="item-notes">
          <h2 className="m-0 text-base">{direct ? "What it should say" : "Notes"}</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm">{item.notes}</p>
        </div>
      ) : null}
      <SavedMessage />
    </section>
  );
}
