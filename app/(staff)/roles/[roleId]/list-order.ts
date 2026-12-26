import type { ApplicationListItem, CurrentVotes, LastContact, NeedsYouReason, RoleListPage } from "@/data/access/roles";
import { applicationRatings } from "@/data/hiring/model";
import { stageLabelText } from "@/data/hiring/setup-definition";
import type { ListSort } from "./candidate-list";

/**
 * The role page's candidate list: its Showing choices, its sort and its order, in one place so the profile's
 * Previous and Next (story 20) step through exactly the list the user came from.
 */

export type Chip = {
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
export function chipsFor(page: RoleListPage): Chip[] {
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

export const SORTS = ["name", "stage", "rating", "needs", "docs", "steps", "contact", "votes", "source", "added"] as const;
export type Sort = ListSort;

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

/** The chosen Showing choice, sort and direction of a role page address, and the rows they give, in order. */
export function listFor(page: RoleListPage, ended: boolean, params: { chip?: string; sort?: string; dir?: string }) {
  const chips = chipsFor(page);
  // E07-REQ-74: a Filled or Closed role opens on All; every other role on Active.
  const defaultChip = ended ? "all" : "active";
  const chip = chips.find((c) => c.key === params.chip) ?? chips.find((c) => c.key === defaultChip) ?? chips[0];
  const sort: Sort = SORTS.includes(params.sort as Sort) ? (params.sort as Sort) : "stage";
  const desc = params.dir === "desc";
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
  return { chips, defaultChip, chip, sort, desc, rows };
}
