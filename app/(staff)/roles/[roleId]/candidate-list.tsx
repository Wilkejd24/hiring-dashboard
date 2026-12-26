import Link from "@/components/controls/link";
import type { ApplicationListItem, CurrentVotes, LastContact, NeedsYouReason } from "@/data/access/roles";
import { voteBodies, voteBodyLabel, voteOutcomeLabel } from "@/data/hiring/vote-model";
import { stageLabelText } from "@/data/hiring/setup-definition";
import { Avatar } from "@/components/display/avatar";
import { chipClass } from "@/components/display/chip";
import { TriangleAlert } from "@/components/icons/icons";
import { dayCount, formatChurchDate, formatDay } from "@/components/formatting/format";
import { NeedsYouChip, NO_CONTACT_CHIP, OutcomeBadge, RatingBadge, StageName } from "@/components/candidate/badges";
import { RatingCell } from "./rating-cell";
import { CandidateActions, type RowPerson } from "./row-actions";
import { RowCheck, SelectionBar, type BulkOptions } from "./selection";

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
  personOf,
  rates,
  bulk = null,
  profileQuery = "",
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
  /** Story 17.3: what the row's ⋯ menu offers. */
  personOf: (a: ApplicationListItem) => RowPerson;
  /** Story 17.3: the viewer may set ratings on these rows. */
  rates: boolean;
  /** Stories 7.15 and 16.4: set for users with at least one action on several candidates. */
  bulk?: BulkOptions | null;
  /** Story 20 (E07-REQ-117): the list's Showing choice and sort, carried in each profile link so Previous and Next follow this list. */
  profileQuery?: string;
}) {
  return (
    <div className="flex flex-col gap-3" data-testid="candidate-list">
      <div className="overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card">
        <table className="block w-full text-left text-sm min-[760px]:table">
          <caption className="sr-only">Candidates for {roleTitle}</caption>
          <thead className="max-[759px]:hidden">
            <tr className="border-b border-divider bg-surface-subtle">
              {COLUMNS.map((c) => {
                const sorted = c.key === sort;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={sorted ? (desc ? "descending" : "ascending") : undefined}
                    className={`px-4 py-2.5 text-[13px] font-semibold whitespace-nowrap text-text-muted ${c.optional ? `col-${c.key}` : ""}`}
                  >
                    <Link href={sortHref(c.key, sorted && !desc ? "desc" : "asc")}>
                      {c.label}
                      <span aria-hidden="true" className={sorted ? "text-accent" : "text-text-faint"}>
                        {sorted ? (desc ? " ↑" : " ↓") : " ↕"}
                      </span>
                    </Link>
                  </th>
                );
              })}
              <th scope="col" className="w-0 px-2 py-2.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-divider max-[759px]:block">
            {rows.map((a) => {
              const needs = needsOf(a) ?? [];
              const steps = stepCount(a);
              return (
                <tr
                  key={a.id}
                  className={`relative hover:bg-surface-subtle max-[759px]:flex max-[759px]:flex-wrap max-[759px]:items-center max-[759px]:gap-x-3 max-[759px]:py-3 max-[759px]:pr-14 max-[759px]:pl-4 max-[759px]:before:order-3 max-[759px]:before:basis-full max-[759px]:before:content-[''] ${a.outcome ? "text-text-muted" : ""}`}
                  data-testid="candidate-row"
                >
                  <td className="flex items-center gap-2.5 whitespace-nowrap px-4 py-3 max-[759px]:order-1 max-[759px]:max-w-full max-[759px]:min-w-0 max-[759px]:p-0 max-[759px]:whitespace-normal">
                    {bulk && a.outcome === null ? <RowCheck id={a.id} name={a.name} /> : null}
                    <Avatar name={a.name} id={a.id} size={28} />
                    <Link
                      href={`/roles/${roleId}/applications/${a.id}${profileQuery ? `?${profileQuery}` : ""}`}
                      className="min-w-0 break-words font-semibold text-text no-underline hover:underline max-[759px]:after:absolute max-[759px]:after:inset-0"
                    >
                      {a.name}
                    </Link>
                    {a.outcome === null && a.firstOpenedAt === null ? (
                      <span className="inline-flex" title="Not opened" data-testid="not-opened-marker">
                        <span aria-hidden="true" className="size-2 rounded-full bg-info-text" />
                        <span className="sr-only">Not opened</span>
                      </span>
                    ) : null}
                    {a.hasEmail ? null : (
                      <span className="text-warning-text" title="No email address: can't get messages" data-testid="no-email-marker">
                        <TriangleAlert size={14} />
                        <span className="sr-only">No email address</span>
                      </span>
                    )}
                  </td>
                  {/* On a phone the stage lines up under the name, past the tick box and avatar. */}
                  <td className={`px-4 py-3 whitespace-nowrap max-[759px]:order-4 max-[759px]:p-0 max-[759px]:whitespace-normal max-[759px]:pl-[38px]! ${bulk && a.outcome === null ? "max-[759px]:group-data-[selecting]/list:pl-[84px]!" : ""}`}>
                    {a.outcome ? (
                      <>
                        <OutcomeBadge outcome={a.outcome} /> <span className="text-text-muted">at {stageLabelText(a.stage)}</span>
                      </>
                    ) : (
                      <StageName stage={a.stage} />
                    )}
                  </td>
                  <td className="px-4 py-3 max-[759px]:order-2 max-[759px]:ml-auto max-[759px]:p-0">
                    {rates ? <RatingCell applicationId={a.id} name={a.name} rating={a.rating} keepOrder={sort === "rating"} /> : <RatingBadge rating={a.rating} />}
                  </td>
                  <td
                    className={`px-4 py-3 max-[759px]:order-5 max-[759px]:ml-auto max-[759px]:p-0 ${needs.length === 0 ? PHONE_HIDDEN : ""}`}
                    data-testid="needs-you"
                  >
                    <span className="flex flex-wrap gap-1 max-[759px]:justify-end">
                      {needs.slice(0, 3).map((r) => (
                        <NeedsYouChip key={r.key} label={r.label} />
                      ))}
                      {needs.length > 3 ? <span className={chipClass("neutral")}>+{needs.length - 3}</span> : null}
                    </span>
                  </td>
                  <td className={`px-4 py-3 tabular-nums col-docs ${PHONE_HIDDEN}`} data-testid="document-count">
                    {documentCount(a)}
                  </td>
                  <td className={`px-4 py-3 whitespace-nowrap tabular-nums col-steps ${PHONE_HIDDEN}`} data-testid="step-count">
                    {steps ? stepProgressText(steps) : <span className="text-text-muted">—</span>}
                  </td>
                  <td
                    className={`px-4 py-3 tabular-nums max-[759px]:order-5 max-[759px]:ml-auto max-[759px]:p-0 ${needs.length > 0 ? PHONE_HIDDEN : ""}`}
                    data-testid="last-contact"
                  >
                    <LastContactCell contact={contactOf(a)} now={now} />
                  </td>
                  <td className={`px-4 py-3 col-votes ${PHONE_HIDDEN}`} data-testid="votes">
                    <VotesCell votes={votesOf(a)} now={now} />
                  </td>
                  <td className={`px-4 py-3 col-source ${PHONE_HIDDEN}`} data-testid="candidate-source">
                    {a.source ?? <span className="text-text-muted">—</span>}
                  </td>
                  <td className={`px-4 py-3 tabular-nums text-text-muted ${PHONE_HIDDEN}`}>{formatDay(a.createdAt)}</td>
                  <td className="px-2 py-1.5 text-right max-[759px]:absolute max-[759px]:top-1/2 max-[759px]:right-1.5 max-[759px]:-translate-y-1/2 max-[759px]:p-0">
                    <CandidateActions person={personOf(a)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="px-4 py-4 text-sm text-text-muted">No candidates match this filter.</p> : null}
      </div>
      {bulk ? <SelectionBar roleId={roleId} {...bulk} /> : null}
    </div>
  );
}

/** E07-REQ-03: "2 of 3 done", and "· 1 sent" while a sent step is not done. */
export function stepProgressText(c: { completed: number; total: number; sent: number }): string {
  return `${c.completed} of ${c.total} done${c.sent > 0 ? ` · ${c.sent} sent` : ""}`;
}

/** E05-REQ-26: the flag with the days since last contact, or the date of the last contact. */
export function LastContactCell({ contact, now }: { contact: LastContact | undefined; now: Date }) {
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
