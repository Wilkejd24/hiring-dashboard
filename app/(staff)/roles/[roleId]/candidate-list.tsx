import Link from "next/link";
import type { ApplicationListItem, CurrentVotes, LastContact, NeedsYouReason } from "@/src/access/roles";
import { voteBodies, voteBodyLabel, voteOutcomeLabel } from "@/src/hiring/model";
import { stageLabelText } from "@/src/hiring/setup-definition";
import { dayCount, formatChurchDate, formatDay } from "../../format";
import { NeedsYouChip, NO_CONTACT_CHIP, OutcomeBadge, RatingBadge, StageName } from "../badges";
import { ColumnsShell } from "./columns-shell";

/**
 * Story 7.4 (E07-REQ-69..73): the role page's candidate list. One table: below
 * 760px every row is two lines (name and rating, then stage and the Needs-you
 * chip or the last contact) with no sideways scroll; from 760px it is a table
 * with Name, Stage, Rating, Needs you, Last contact and Added, and Docs, Steps,
 * Source and Votes behind Columns.
 */

export type ListSort = "name" | "stage" | "rating" | "needs" | "docs" | "steps" | "contact" | "votes" | "source" | "added";

/** `optional` columns are hidden until chosen in Columns; */
const COLUMNS: { key: ListSort; label: string; optional?: boolean }[] = [
  { key: "name", label: "Name" },
  { key: "stage", label: "Stage" },
  { key: "rating", label: "Rating" },
  { key: "needs", label: "Needs you" },
  { key: "docs", label: "Docs", optional: true },
  { key: "steps", label: "Steps", optional: true },
  { key: "contact", label: "Last contact" },
  { key: "votes", label: "Votes", optional: true },
  { key: "source", label: "Source", optional: true },
  { key: "added", label: "Added" },
];

/** Cells outside the phone's two lines. */
const PHONE_HIDDEN = "max-[759px]:hidden";

export type ShowingOption = { key: string; label: string; count: number };

/** E07-REQ-73: one "Showing" menu replaces the filter chips. A plain details element: links, so it works before the page is interactive. */
export function ShowingMenu({ options, current, href }: { options: ShowingOption[]; current: string; href: (key: string) => string }) {
  const active = options.find((o) => o.key === current) ?? options[0];
  return (
    <details className="relative" data-testid="showing-menu">
      <summary className="cursor-pointer list-none rounded-md border border-charcoal bg-white px-3 py-1.5 text-sm font-semibold text-charcoal hover:bg-alabaster" data-testid="showing-summary">
        Showing: {active.label} <b className="tabular-nums">{active.count}</b> ▾
      </summary>
      <div className="absolute left-0 z-10 mt-1 flex min-w-56 flex-col rounded-md border border-alabaster bg-white py-1 shadow-md" role="group" aria-label="Show candidates">
        {options.map((o) => (
          <Link
            key={o.key}
            href={href(o.key)}
            aria-current={o.key === active.key ? "true" : undefined}
            className={`flex items-center justify-between gap-4 px-3 py-2 text-sm no-underline hover:bg-alabaster ${o.key === active.key ? "font-bold" : ""}`}
            data-testid="stage-chip"
          >
            {o.label}
            <b className="tabular-nums">{o.count}</b>
          </Link>
        ))}
      </div>
    </details>
  );
}

export function CandidateList({
  roleId,
  roleTitle,
  rows,
  sort,
  desc,
  sortHref,
  now,
  documentCount,
  stepCount,
  contactOf,
  votesOf,
  needsOf,
}: {
  roleId: string;
  roleTitle: string;
  rows: ApplicationListItem[];
  sort: ListSort;
  desc: boolean;
  sortHref: (key: ListSort, dir: "asc" | "desc") => string;
  now: Date;
  documentCount: (a: ApplicationListItem) => number;
  stepCount: (a: ApplicationListItem) => { completed: number; total: number; sent: number } | null;
  contactOf: (a: ApplicationListItem) => LastContact | undefined;
  votesOf: (a: ApplicationListItem) => CurrentVotes | undefined;
  needsOf: (a: ApplicationListItem) => NeedsYouReason[] | undefined;
}) {
  return (
    <ColumnsShell>
      <div className="rounded-md border border-alabaster bg-white">
        <table className="block w-full text-left text-sm min-[760px]:table">
          <caption className="sr-only">Candidates for {roleTitle}</caption>
          <thead className="max-[759px]:hidden">
            <tr className="border-b-2 border-alabaster">
              {COLUMNS.map((c) => {
                const sorted = c.key === sort;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={sorted ? (desc ? "descending" : "ascending") : undefined}
                    className={`px-3 py-2.5 text-[13px] font-semibold whitespace-nowrap text-espresso ${c.optional ? `col-${c.key}` : ""}`}
                  >
                    <Link href={sortHref(c.key, sorted && !desc ? "desc" : "asc")}>
                      {c.label}
                      <span aria-hidden="true" className={sorted ? "text-terracotta" : "text-[#b3a98f]"}>
                        {sorted ? (desc ? " ↑" : " ↓") : " ↕"}
                      </span>
                    </Link>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="max-[759px]:block">
            {rows.map((a) => {
              const needs = needsOf(a) ?? [];
              const steps = stepCount(a);
              return (
                <tr
                  key={a.id}
                  className={`relative border-b border-alabaster last:border-b-0 max-[759px]:grid max-[759px]:grid-cols-[minmax(0,1fr)_auto] max-[759px]:items-center max-[759px]:gap-x-3 max-[759px]:gap-y-1 max-[759px]:px-3 max-[759px]:py-3 ${a.outcome ? "text-[#6d6a66]" : ""}`}
                  data-testid="candidate-row"
                >
                  <td className="px-3 py-3 max-[759px]:p-0">
                    <Link
                      href={`/roles/${roleId}/applications/${a.id}`}
                      className="font-bold text-espresso underline-offset-4 hover:underline max-[759px]:after:absolute max-[759px]:after:inset-0"
                    >
                      {a.name}
                    </Link>
                    {a.hasEmail ? null : (
                      <span className="ml-1.5" title="No email address: can't get messages" data-testid="no-email-marker">
                        <span aria-hidden="true">⚠</span>
                        <span className="sr-only">No email address</span>
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 max-[759px]:col-start-1 max-[759px]:row-start-2 max-[759px]:p-0">
                    {a.outcome ? (
                      <>
                        <OutcomeBadge outcome={a.outcome} /> <span className="text-[#6d6a66]">at {stageLabelText(a.stage)}</span>
                      </>
                    ) : (
                      <StageName stage={a.stage} />
                    )}
                  </td>
                  <td className="px-3 py-3 max-[759px]:col-start-2 max-[759px]:row-start-1 max-[759px]:p-0 max-[759px]:justify-self-end">
                    <RatingBadge rating={a.rating} />
                  </td>
                  <td
                    className={`px-3 py-3 max-[759px]:col-start-2 max-[759px]:row-start-2 max-[759px]:justify-self-end max-[759px]:p-0 ${needs.length === 0 ? PHONE_HIDDEN : ""}`}
                    data-testid="needs-you"
                  >
                    <span className="flex flex-wrap gap-1 max-[759px]:justify-end">
                      {needs.map((r) => (
                        <NeedsYouChip key={r.key} label={r.label} />
                      ))}
                    </span>
                  </td>
                  <td className={`px-3 py-3 tabular-nums col-docs ${PHONE_HIDDEN}`} data-testid="document-count">
                    {documentCount(a)}
                  </td>
                  <td className={`px-3 py-3 whitespace-nowrap tabular-nums col-steps ${PHONE_HIDDEN}`} data-testid="step-count">
                    {steps ? stepProgressText(steps) : <span className="text-[#6d6a66]">—</span>}
                  </td>
                  <td
                    className={`px-3 py-3 tabular-nums max-[759px]:col-start-2 max-[759px]:row-start-2 max-[759px]:justify-self-end max-[759px]:p-0 ${needs.length > 0 ? PHONE_HIDDEN : ""}`}
                    data-testid="last-contact"
                  >
                    <LastContactCell contact={contactOf(a)} now={now} />
                  </td>
                  <td className={`px-3 py-3 col-votes ${PHONE_HIDDEN}`} data-testid="votes">
                    <VotesCell votes={votesOf(a)} now={now} />
                  </td>
                  <td className={`px-3 py-3 col-source ${PHONE_HIDDEN}`} data-testid="candidate-source">
                    {a.source ?? <span className="text-[#6d6a66]">—</span>}
                  </td>
                  <td className={`px-3 py-3 tabular-nums ${PHONE_HIDDEN}`}>{formatDay(a.createdAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="px-3 py-4 text-sm text-[#6d6a66]">No candidates match this filter.</p> : null}
      </div>
    </ColumnsShell>
  );
}

/** E07-REQ-03: "2 of 3 done", and "· 1 sent" while a sent step is not done. */
export function stepProgressText(c: { completed: number; total: number; sent: number }): string {
  return `${c.completed} of ${c.total} done${c.sent > 0 ? ` · ${c.sent} sent` : ""}`;
}

/** E05-REQ-26: the flag with the days since last contact, or the date of the last contact. */
function LastContactCell({ contact, now }: { contact: LastContact | undefined; now: Date }) {
  if (!contact) return null;
  if (contact.noContact) {
    return (
      <span className={NO_CONTACT_CHIP} data-testid="no-contact-flag">
        <span aria-hidden="true">⚠ </span>No reply in {dayCount(contact.daysSinceContact)}
      </span>
    );
  }
  return <span className="whitespace-nowrap">{formatChurchDate(contact.lastContactOn, now)}</span>;
}

/** E03-REQ-48: each current vote with its outcome and date, one per line ("Committee: Recommended · Dec 18"). */
function VotesCell({ votes, now }: { votes: CurrentVotes | undefined; now: Date }) {
  if (!votes) return null;
  return (
    <>
      {voteBodies.map((body) => {
        const v = votes[body];
        return v ? (
          <span key={body} className="block whitespace-nowrap" data-testid={`votes-${body}`}>
            {voteBodyLabel(body)}: {voteOutcomeLabel(v.outcome)} · <span className="tabular-nums">{formatChurchDate(v.decidedOn, now)}</span>
          </span>
        ) : null;
      })}
    </>
  );
}
