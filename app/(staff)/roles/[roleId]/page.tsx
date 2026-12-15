import Link from "next/link";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getRole, ROLE_NOT_FOUND, type ApplicationListItem, type RolePage } from "@/src/access/roles";
import { listShareLinks } from "@/src/access/share-links";
import { acceptsCandidates, acceptsImport } from "@/src/hiring/model";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../refused";
import { SavedMessage } from "../ui";
import { CandidateList } from "./candidate-list";
import { listFor, type Sort } from "./list-order";
import { ShowingMenu } from "./showing-menu";
import { AddCandidateButton } from "./add-candidate-dialog";
import { NotAvailable, RoleHeader } from "./role-header";

export const dynamic = "force-dynamic";

type Search = { chip?: string | string[]; sort?: string | string[]; dir?: string | string[]; deleted?: string | string[] };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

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

  // Story 7.15 (E07-REQ-88): managers of share links can tick open candidates on an Open or On hold role.
  const canShare = can(staff.appRole, "share_link.manage") && acceptsCandidates(role.status);
  const shareLinks = canShare ? await listShareLinks(actorFromSession(staff), role.id) : null;
  const share = canShare
    ? {
        candidates: page.applications.filter((a) => a.outcome === null).map((a) => ({ id: a.id, name: a.name })),
        links: (shareLinks?.links ?? []).filter((l) => l.status === "active").map((l) => ({ id: l.id, label: l.label })),
      }
    : null;
  const { chips, defaultChip, chip, sort, desc, rows } = listFor(page, ended, { chip: one(search.chip), sort: one(search.sort), dir: one(search.dir) });
  const showing = chips.filter((c) => c.key !== "needs-you");
  const needsChip = chips.find((c) => c.key === "needs-you");
  const docCount = (a: ApplicationListItem) => page.documentCounts[a.id] ?? 0;
  const stepCount = (a: ApplicationListItem) => page.stepCounts[a.id] ?? null;
  const contactOf = (a: ApplicationListItem) => page.lastContact[a.id];
  const votesOf = (a: ApplicationListItem) => page.votes[a.id];
  const needsOf = (a: ApplicationListItem) => page.needsYou[a.id];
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
      <RoleHeader role={role} tab="candidates" manages={manages} decisionReadout={page.decisionReadout} sends={can(staff.appRole, "message.send")} canImport={imports} canShare={canShare} waiting={page.decisionWaiting} />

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
            share={share}
            profileQuery={href({}).split("?")[1] ?? ""}
          />
        </>
      )}
      <SavedMessage />
    </section>
  );
}
