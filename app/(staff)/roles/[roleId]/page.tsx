import Link from "next/link";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getRole, ROLE_NOT_FOUND, type ApplicationListItem, type CurrentVotes, type LastContact, type NeedsYouReason, type RolePage } from "@/src/access/roles";
import { listShareLinks } from "@/src/access/share-links";
import { acceptsCandidates, acceptsImport, applicationRatings } from "@/src/hiring/model";
import { stageLabelText } from "@/src/hiring/setup-definition";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../refused";
import { SavedMessage } from "../ui";
import { CandidateList, type ListSort } from "./candidate-list";
import { ShowingMenu } from "./showing-menu";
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
type Sort = ListSort;

const OUTCOME_ORDER = ["hired", "declined", "withdrew"] as const;
const outcomeRank = (a: ApplicationListItem) => (a.outcome ? OUTCOME_ORDER.indexOf(a.outcome) : OUTCOME_ORDER.length);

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
  // Story 7.2 (E07-REQ-75): a Filled or Closed role has no tools for adding people.
  const ended = role.status === "filled" || role.status === "closed";
  const imports = can(staff.appRole, "candidate.import") && acceptsImport(role.status) && !ended;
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
  // E07-REQ-74: a Filled or Closed role opens on All; every other role on Active.
  const defaultChip = ended ? "all" : "active";
  const chip = chips.find((c) => c.key === one(search.chip)) ?? chips.find((c) => c.key === defaultChip) ?? chips[0];
  const showing = chips.filter((c) => c.key !== "needs-you");
  const needsChip = chips.find((c) => c.key === "needs-you");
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
  // E07-REQ-74: on an ended role's All list, in the default order, Hired come first, then Declined, then Withdrew.
  if (ended && chip.key === "all" && sort === "stage") rows.sort((a, b) => outcomeRank(a) - outcomeRank(b));
  if (desc) rows.reverse();
  const href = (next: { chip?: string; sort?: Sort; dir?: string }) => {
    const q = new URLSearchParams();
    const c = next.chip ?? chip.key;
    if (c !== defaultChip) q.set("chip", c);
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
            <div className="flex flex-wrap items-center gap-2">
              <ShowingMenu options={showing.map(({ key, label, count }) => ({ key, label, count }))} current={chip.key} hrefs={Object.fromEntries(showing.map((c) => [c.key, href({ chip: c.key })]))} />
              {needsChip ? (
                <Link
                  href={href({ chip: chip.key === "needs-you" ? defaultChip : "needs-you" })}
                  aria-pressed={chip.key === "needs-you"}
                  className={`rounded-full border px-3 py-1 text-[13px] font-semibold no-underline ${
                    chip.key === "needs-you" ? "border-charcoal bg-charcoal text-white" : "border-terracotta bg-white text-espresso hover:bg-alabaster"
                  }`}
                  data-testid="needs-you-filter"
                >
                  Needs you ({needsChip.count})
                </Link>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {addsCandidates ? <AddCandidateButton roleId={role.id} roleTitle={role.title} /> : null}
              {importButton}
            </div>
          </div>
          <CandidateList
            roleId={role.id}
            roleTitle={role.title}
            rows={rows}
            sort={sort}
            desc={desc}
            sortHref={(key, dir) => href({ sort: key, dir })}
            now={now}
            documentCount={docCount}
            stepCount={stepCount}
            contactOf={contactOf}
            votesOf={votesOf}
            needsOf={needsOf}
          />
        </>
      )}
      {shareCard}
      <SavedMessage />
    </section>
  );
}
