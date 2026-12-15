import Link from "next/link";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getRole, ROLE_NOT_FOUND, type ApplicationListItem, type CurrentVotes, type LastContact, type NeedsYouReason, type RolePage } from "@/src/access/roles";
import { listShareLinks } from "@/src/access/share-links";
import { acceptsCandidates, acceptsImport, applicationRatings, voteBodies, voteBodyLabel, voteOutcomeLabel } from "@/src/hiring/model";
import { stageLabelText } from "@/src/hiring/setup-definition";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { dayCount, formatChurchDate, formatDay } from "../../format";
import { Refused } from "../../refused";
import { NeedsYouChip, NO_CONTACT_CHIP, OutcomeBadge, RatingBadge, StageName } from "../badges";
import { SavedMessage } from "../ui";
import { AddCandidateButton } from "./add-candidate-dialog";
import { ShareLinksCard } from "./share-links-card";
import { NotAvailable, RoleHeader } from "./role-header";

export const dynamic = "force-dynamic";

type Search = { chip?: string | string[]; sort?: string | string[]; dir?: string | string[]; deleted?: string | string[] };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

type Chip = {
  key: string;
  label: string;
  count: number;
  matches: (a: ApplicationListItem) => boolean;
  /** Story 6.11: the Archived chip lists `archivedApplications` instead of `applications`. */
  archived?: boolean;
};

/**
 * E02-UX-23, 24: Active, each current stage, older stages still holding open
 * applications, Ended, All; then Archived (E06-REQ-29) when the viewer may
 * archive and the role has archived candidates.
 */
function chipsFor(page: RolePage): Chip[] {
  const apps = page.applications;
  const open = (a: ApplicationListItem) => a.outcome === null;
  // Story 7.5 (E07-REQ-68): only applications with a Needs-you reason.
  const needsYou = (a: ApplicationListItem) => (page.needsYou[a.id]?.length ?? 0) > 0;
  const current = page.role.currentVersion.definition.stages;
  const currentIds = new Set(current.map((s) => s.id));
  const stageChip = (stageId: string, label: string): Chip => {
    const matches = (a: ApplicationListItem) => open(a) && a.stage.stageId === stageId;
    return { key: `stage:${stageId}`, label, count: apps.filter(matches).length, matches };
  };
  const older = new Map<string, ApplicationListItem>();
  for (const a of apps) if (open(a) && !currentIds.has(a.stage.stageId) && !older.has(a.stage.stageId)) older.set(a.stage.stageId, a);
  return [
    { key: "active", label: "Active", count: apps.filter(open).length, matches: open },
    { key: "needs-you", label: "Needs you", count: apps.filter(needsYou).length, matches: needsYou },
    ...current.map((s) => stageChip(s.id, s.name)),
    ...[...older.values()].map((a) => stageChip(a.stage.stageId, stageLabelText(a.stage))),
    { key: "ended", label: "Ended", count: apps.filter((a) => !open(a)).length, matches: (a) => !open(a) },
    { key: "all", label: "All", count: apps.length, matches: () => true },
    ...(page.archivedApplications.length > 0
      ? [{ key: "archived", label: "Archived", count: page.archivedApplications.length, matches: () => true, archived: true }]
      : []),
  ];
}

const SORTS = ["name", "stage", "rating", "needs", "docs", "steps", "contact", "votes", "source", "added"] as const;
type Sort = (typeof SORTS)[number];
const COLUMNS: { key: Sort; label: string; narrowHidden?: boolean }[] = [
  { key: "name", label: "Name" },
  { key: "stage", label: "Stage" },
  { key: "rating", label: "Rating" },
  { key: "needs", label: "Needs you" },
  { key: "docs", label: "Docs" },
  { key: "steps", label: "Steps" },
  { key: "contact", label: "Last contact" },
  { key: "votes", label: "Votes" },
  { key: "source", label: "Source", narrowHidden: true },
  { key: "added", label: "Added", narrowHidden: true },
];

const ratingRank = (a: ApplicationListItem) => (a.rating ? applicationRatings.indexOf(a.rating) : applicationRatings.length);

/** E03-REQ-48: furthest along first: Approved, Recommended, then any Declined vote, then no vote. */
function voteRank(v: CurrentVotes | undefined): number {
  if (v?.consistory) return v.consistory.outcome === "approved" ? 0 : 2;
  if (v?.committee) return v.committee.outcome === "recommended" ? 1 : 2;
  return 3;
}

/** E02-UX-25, 26: every column sorts; the default is stage order, then rating. */
const contactRank = (a: ApplicationListItem, contact: (a: ApplicationListItem) => LastContact | undefined) =>
  a.outcome ? 2 : contact(a)?.noContact ? 0 : 1;
// No entry sorts last in its group.
const contactDay = (a: ApplicationListItem, contact: (a: ApplicationListItem) => LastContact | undefined) => contact(a)?.lastContactOn ?? "9999-12-31";

function compare(
  sort: Sort,
  docs: (a: ApplicationListItem) => number,
  steps: (a: ApplicationListItem) => { completed: number; total: number } | null,
  contact: (a: ApplicationListItem) => LastContact | undefined,
  votes: (a: ApplicationListItem) => CurrentVotes | undefined,
  needs: (a: ApplicationListItem) => NeedsYouReason[] | undefined,
): (a: ApplicationListItem, b: ApplicationListItem) => number {
  const byName = (a: ApplicationListItem, b: ApplicationListItem) => a.name.localeCompare(b.name);
  const byStage = (a: ApplicationListItem, b: ApplicationListItem) => (a.outcome ? 1 : 0) - (b.outcome ? 1 : 0) || a.stageOrder - b.stageOrder;
  switch (sort) {
    case "name":
      return byName;
    case "rating":
      return (a, b) => ratingRank(a) - ratingRank(b) || byStage(a, b) || byName(a, b);
    case "needs":
      // Most reasons first, then by stage; never by rating (E07-REQ-66).
      return (a, b) => (needs(b)?.length ?? 0) - (needs(a)?.length ?? 0) || byStage(a, b) || byName(a, b);
    case "docs":
      return (a, b) => docs(a) - docs(b) || byName(a, b);
    case "steps":
      // Completed, then total; an application without steps first.
      return (a, b) =>
        (steps(a)?.completed ?? -1) - (steps(b)?.completed ?? -1) || (steps(a)?.total ?? -1) - (steps(b)?.total ?? -1) || byName(a, b);
    case "contact":
      // Ascending: flagged first (longest wait first), then other open applications
      // by last contact, then ended ones; descending reverses it.
      return (a, b) => contactRank(a, contact) - contactRank(b, contact) || contactDay(a, contact).localeCompare(contactDay(b, contact)) || byName(a, b);
    case "votes":
      return (a, b) => voteRank(votes(a)) - voteRank(votes(b)) || byStage(a, b) || byName(a, b);
    case "source":
      return (a, b) => (a.source ?? "").localeCompare(b.source ?? "") || byName(a, b);
    case "added":
      return (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || byName(a, b);
    default:
      return (a, b) => byStage(a, b) || ratingRank(a) - ratingRank(b) || byName(a, b);
  }
}

export default async function RoleCandidatesPage({
  params,
  searchParams,
}: {
  params: Promise<{ roleId: string }>;
  searchParams: Promise<Search>;
}) {
  const { roleId } = await params;
  const search = await searchParams;
  const staff = await requireStaffSession();
  // One "now" for the flag and the dates shown beside it.
  const now = new Date();
  let page: RolePage | null;
  try {
    page = await getRole(actorFromSession(staff), roleId, now);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!page) return <NotAvailable message={ROLE_NOT_FOUND} />;
  const { role } = page;
  const manages = can(staff.appRole, "role.manage");
  const addsCandidates = can(staff.appRole, "candidate.manage") && acceptsCandidates(role.status);
  // E02-UX-28a: Import CSV on every role past Draft, Filled and Closed included.
  const imports = can(staff.appRole, "candidate.import") && acceptsImport(role.status);
  const importButton = imports ? (
    <Link href={`/roles/${role.id}/import`} className="rounded-md border border-charcoal bg-white px-3 py-1.5 text-sm font-semibold text-charcoal no-underline hover:bg-alabaster" data-testid="import-csv">
      Import CSV
    </Link>
  ) : null;

  // E03-REQ-24, 35: every role past Draft lists its share links (interviewers read them too).
  const shareLinks = role.status === "draft" ? null : await listShareLinks(actorFromSession(staff), role.id);
  const shareCard = shareLinks ? (
    <ShareLinksCard
      roleId={role.id}
      links={shareLinks.links}
      openedCount={shareLinks.openedCount}
      attachmentCount={role.attachmentCount}
      candidates={page.applications.filter((a) => a.outcome === null).map((a) => ({ id: a.id, name: a.name }))}
      roleCandidates={page.applications.map((a) => ({ id: a.id, name: a.name, outcome: a.outcome }))}
      canManage={can(staff.appRole, "share_link.manage")}
      shareable={acceptsCandidates(role.status)}
    />
  ) : null;

  const chips = chipsFor(page);
  const chip = chips.find((c) => c.key === one(search.chip)) ?? chips[0];
  const sortParam = one(search.sort);
  const sort: Sort = SORTS.includes(sortParam as Sort) ? (sortParam as Sort) : "stage";
  const desc = one(search.dir) === "desc";
  const docCount = (a: ApplicationListItem) => page.documentCounts[a.id] ?? 0;
  // E04-REQ-36: "2 of 3 steps"; an application whose version has no steps sorts first.
  const stepCount = (a: ApplicationListItem) => page.stepCounts[a.id] ?? null;
  const contactOf = (a: ApplicationListItem) => page.lastContact[a.id];
  const votesOf = (a: ApplicationListItem) => page.votes[a.id];
  const needsOf = (a: ApplicationListItem) => page.needsYou[a.id];
  const rows = (chip.archived ? page.archivedApplications : page.applications).filter(chip.matches).sort(compare(sort, docCount, stepCount, contactOf, votesOf, needsOf));
  if (desc) rows.reverse();
  const href = (next: { chip?: string; sort?: Sort; dir?: string }) => {
    const q = new URLSearchParams();
    const c = next.chip ?? chip.key;
    if (c !== "active") q.set("chip", c);
    const s = next.sort ?? sort;
    if (s !== "stage") q.set("sort", s);
    const d = next.dir ?? (desc ? "desc" : "asc");
    if (d === "desc") q.set("dir", d);
    const qs = q.toString();
    return `/roles/${role.id}${qs ? `?${qs}` : ""}`;
  };

  return (
    <section className="flex flex-col gap-4">
      <RoleHeader role={role} tab="candidates" manages={manages} decisionReadout={page.decisionReadout} sends={can(staff.appRole, "message.send")} />

      {one(search.deleted) === "1" ? (
        <p role="status" className="rounded-md border border-l-4 border-charcoal bg-alabaster px-3 py-2.5 text-sm" data-testid="deleted-notice">
          The candidate was deleted permanently.
        </p>
      ) : null}

      {role.status === "draft" ? (
        <p className="rounded-lg border border-alabaster bg-white px-4 py-6 text-base" data-testid="draft-notice">
          Open the role to add candidates.{" "}
          <Link href={`/roles/${role.id}/setup`} className="font-semibold underline underline-offset-4">
            Go to Setup
          </Link>
        </p>
      ) : page.applications.length === 0 && page.archivedApplications.length === 0 ? (
        <div className="rounded-lg border border-alabaster bg-white px-5 py-10 text-center" data-testid="no-candidates">
          <h2 className="text-xl">No candidates yet</h2>
          <p className="mt-1 text-sm text-[#6d6a66]">
            {imports ? "Add a candidate by hand or import a CSV from an earlier tool." : "Add a candidate by hand."}
          </p>
          {addsCandidates || imports ? (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {addsCandidates ? <AddCandidateButton roleId={role.id} roleTitle={role.title} /> : null}
              {importButton}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by stage">
              {chips.map((c) => (
                <Link
                  key={c.key}
                  href={href({ chip: c.key })}
                  aria-current={c.key === chip.key ? "true" : undefined}
                  className={`rounded-full border px-3 py-1 text-[13px] font-semibold no-underline ${
                    c.key === chip.key
                      ? "border-charcoal bg-charcoal text-white hover:border-espresso hover:bg-espresso"
                      : "border-alabaster bg-white hover:border-charcoal"
                  }`}
                  data-testid="stage-chip"
                >
                  {c.label}
                  <b className="ml-1 font-bold tabular-nums">{c.count}</b>
                </Link>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {addsCandidates ? <AddCandidateButton roleId={role.id} roleTitle={role.title} /> : null}
              {importButton}
            </div>
          </div>
          <div className="overflow-x-auto rounded-md border border-alabaster bg-white">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Candidates for {role.title}</caption>
              <thead>
                <tr className="border-b-2 border-alabaster">
                  {COLUMNS.map((c) => {
                    const sorted = c.key === sort;
                    return (
                      <th
                        key={c.key}
                        scope="col"
                        aria-sort={sorted ? (desc ? "descending" : "ascending") : undefined}
                        className={`px-3 py-2.5 text-[13px] font-semibold whitespace-nowrap text-espresso ${c.narrowHidden ? "hidden md:table-cell" : ""}`}
                      >
                        <Link href={href({ sort: c.key, dir: sorted && !desc ? "desc" : "asc" })}>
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
              <tbody>
                {rows.map((a) => (
                  <tr
                    key={a.id}
                    className={`border-b border-alabaster last:border-b-0 ${a.outcome ? "text-[#6d6a66]" : ""}`}
                    data-testid="candidate-row"
                  >
                    <td className="px-3 py-3">
                      <Link href={`/roles/${role.id}/applications/${a.id}`} className="font-bold text-espresso underline-offset-4 hover:underline">
                        {a.name}
                      </Link>
                      {a.hasEmail ? null : (
                        <span className="ml-1.5" title="No email address: can't get messages" data-testid="no-email-marker">
                          <span aria-hidden="true">⚠</span>
                          <span className="sr-only">No email address</span>
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {a.outcome ? (
                        <>
                          <OutcomeBadge outcome={a.outcome} /> <span className="text-[#6d6a66]">at {stageLabelText(a.stage)}</span>
                        </>
                      ) : (
                        <StageName stage={a.stage} />
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <RatingBadge rating={a.rating} />
                    </td>
                    <td className="px-3 py-3" data-testid="needs-you">
                      <span className="flex flex-wrap gap-1">
                        {(needsOf(a) ?? []).map((r) => (
                          <NeedsYouChip key={r.key} label={r.label} />
                        ))}
                      </span>
                    </td>
                    <td className="px-3 py-3 tabular-nums" data-testid="document-count">
                      {docCount(a)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap tabular-nums" data-testid="step-count">
                      {stepCount(a) ? stepProgressText(stepCount(a)!) : <span className="text-[#6d6a66]">—</span>}
                    </td>
                    <td className="px-3 py-3 tabular-nums" data-testid="last-contact">
                      <LastContactCell contact={contactOf(a)} now={now} />
                    </td>
                    <td className="px-3 py-3" data-testid="votes">
                      <VotesCell votes={votesOf(a)} now={now} />
                    </td>
                    <td className="hidden px-3 py-3 md:table-cell" data-testid="candidate-source">
                      {a.source ?? <span className="text-[#6d6a66]">—</span>}
                    </td>
                    <td className="hidden px-3 py-3 tabular-nums md:table-cell">{formatDay(a.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 ? <p className="px-3 py-4 text-sm text-[#6d6a66]">No candidates match this filter.</p> : null}
          </div>
        </>
      )}
      {shareCard}
      <SavedMessage />
    </section>
  );
}

/** E07-REQ-03: "2 of 3 done", and "· 1 sent" while a sent step is not done. */
function stepProgressText(c: { completed: number; total: number; sent: number }): string {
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
