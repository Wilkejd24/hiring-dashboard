import { cookies } from "next/headers";
import Link from "@/components/controls/link";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { listMessageTemplates } from "@/data/access/messages";
import { getRole, ROLE_NOT_FOUND, type ApplicationListItem, type RolePage } from "@/data/access/roles";
import { listShareLinks } from "@/data/access/share-links";
import { acceptsCandidates, acceptsImport } from "@/data/hiring/model";
import { stageLabelText } from "@/data/hiring/setup-definition";
import { rowActions } from "@/data/hiring/row-actions";
import { reviewHref } from "@/data/hiring/review-queue";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import { Card } from "@/components/display/card";
import { EmptyState } from "@/components/display/empty-state";
import { Inbox } from "@/components/icons/icons";
import { button, link } from "@/components/controls/styles";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { CandidateList, LastContactCell } from "./candidate-list";
import { ColumnsMenu, ColumnsShell, SelectToggle, ViewPanes, ViewSwitch } from "./columns-shell";
import { LazyStageBoard } from "./lazy-stage-board";
import type { BoardCard } from "./board-types";
import { viewCookieName } from "./view-cookie";
import { listFor, type Sort } from "./list-order";
import { RowActionsProvider, type RowPerson } from "./row-actions";
import { ShowingMenu } from "./showing-menu";
import { AddCandidateButton } from "./add-candidate-dialog";
import { NotAvailable, RoleHeader } from "./role-header";
import { HiringTeamLine } from "./hiring-team-line";

export const dynamic = "force-dynamic";

type Search = { chip?: string | string[]; sort?: string | string[]; dir?: string | string[]; deleted?: string | string[]; view?: string | string[] };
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
  const manages = can(staff, "role.manage");
  const addsCandidates = can(staff, "candidate.manage") && acceptsCandidates(role.status);
  // E02-UX-28a: Import CSV on every role past Draft, Filled and Closed included.
  // Story 7.2 (E07-REQ-75): a Filled or Closed role has no tools for adding people.
  const ended = role.status === "filled" || role.status === "closed";
  const imports = can(staff, "candidate.import") && acceptsImport(role.status) && !ended;
  const importButton = imports ? (
    <Link href={`/roles/${role.id}/import`} className={button({ variant: "secondary" })} data-testid="import-csv">
      Import CSV
    </Link>
  ) : null;

  // Story 7.15 (E07-REQ-88): managers of share links can tick open candidates on an Open or On hold role.
  const canShare = can(staff, "share_link.manage") && acceptsCandidates(role.status);
  const canMove = can(staff, "application.move") && role.status !== "draft";
  const canSend = can(staff, "message.send") && role.status !== "draft";
  // Both are asked only of someone allowed them, so neither can be refused; they are read at once.
  const [shareLinks, templates] = await Promise.all([
    canShare ? listShareLinks(actorFromSession(staff), role.id) : null,
    canSend ? listMessageTemplates(actorFromSession(staff)) : null,
  ]);
  const share = canShare
    ? {
        candidates: page.applications.filter((a) => a.outcome === null).map((a) => ({ id: a.id, name: a.name })),
        links: (shareLinks?.links ?? []).filter((l) => l.status === "active").map((l) => ({ id: l.id, label: l.label })),
      }
    : null;
  // Story 16.4: move and decline, and send, on several ticked candidates. Every call is checked again on the server.
  // Story 17.2: two to four ticked candidates can be compared.
  const compare = can(staff, "candidate.view") && page.applications.filter((a) => a.outcome === null).length >= 2;
  const bulk =
    canShare || canMove || canSend || compare
      ? {
          people: page.applications.filter((a) => a.outcome === null).map((a) => ({ id: a.id, name: a.name, hasEmail: a.hasEmail })),
          stages: canMove ? role.currentVersion.definition.stages : null,
          templates,
          share,
          compare,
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

  // Story 18.1: a role opened from Today lands on its board; the person's own choice stands otherwise.
  const view = one(search.view) === "board" || (await cookies()).get(viewCookieName(staff.userId))?.value === "board" ? "board" : "list";
  const profileQuery = href({}).split("?")[1] ?? "";
  const stages = role.currentVersion.definition.stages.map((s) => ({ id: s.id, name: s.name }));
  // Story 17.3: each row's ⋯ menu, worked out from what the list already holds.
  const resumes = new Set(page.resumeHolders);
  const personOf = (a: ApplicationListItem): RowPerson => ({
    id: a.id,
    name: a.name,
    hasEmail: a.hasEmail,
    stageId: a.stage.stageId,
    stageText: stageLabelText(a.stage),
    actions: rowActions({ who: staff, archived: Boolean(chip.archived), outcome: a.outcome, hasEmail: a.hasEmail, hasResume: resumes.has(a.id) }),
  });
  // Story 17.1: the board shows the same rows as the list, one column per stage, older stages still holding someone included.
  const columns = stages.map((s) => ({ id: s.id, name: s.name }));
  for (const a of [...page.applications.filter((a) => a.outcome === null), ...rows]) {
    if (!columns.some((c) => c.id === a.stage.stageId)) columns.push({ id: a.stage.stageId, name: stageLabelText(a.stage) });
  }
  const cards: BoardCard[] = rows.map((a) => ({
    id: a.id,
    name: a.name,
    href: `/roles/${role.id}/applications/${a.id}${profileQuery ? `?${profileQuery}` : ""}`,
    stageId: a.stage.stageId,
    rating: a.rating,
    outcome: a.outcome,
    movable: canMove && a.outcome === null && !chip.archived,
    person: personOf(a),
    notOpened: a.outcome === null && a.firstOpenedAt === null,
    needs: (needsOf(a) ?? []).map((r) => r.label),
    contact: contactOf(a) ? <LastContactCell contact={contactOf(a)} now={now} /> : null,
  }));

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <RoleHeader role={role} tab="candidates" manages={manages} decisionReadout={page.decisionReadout} sends={can(staff, "message.send")} canImport={imports} canShare={canShare} waiting={page.decisionWaiting} needYou={needsChip?.count} reviewHref={reviewHref(role.id, page.applications.filter((a) => needsOf(a)?.some((x) => x.key === "new")))} />
      <HiringTeamLine team={page.team} />

      {one(search.deleted) === "1" ? (
        <p role="status" className="rounded-(--radius) border border-border bg-surface-subtle px-3 py-2.5 text-sm" data-testid="deleted-notice">
          The candidate was deleted permanently.
        </p>
      ) : null}

      {role.status === "draft" ? (
        <Card bodyClassName="p-0" data-testid="draft-notice">
          <EmptyState
            title="Open the role to add candidates."
            action={
              <Link href={`/roles/${role.id}/setup`} className={link}>
                Go to Setup
              </Link>
            }
          />
        </Card>
      ) : page.applications.length === 0 && page.archivedApplications.length === 0 ? (
        <Card bodyClassName="p-0" data-testid="no-candidates">
          <EmptyState
            icon={<Inbox size={20} />}
            title="No candidates yet"
            hint={imports ? "Add a candidate by hand or import a CSV from an earlier tool." : "Add a candidate by hand."}
            action={
              addsCandidates || imports ? (
                <div className="flex flex-wrap justify-center gap-2">
                  {addsCandidates ? <AddCandidateButton roleId={role.id} roleTitle={role.title} /> : null}
                  {importButton}
                </div>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <RowActionsProvider roleId={role.id} stages={stages}>
        <ColumnsShell userId={staff.userId} initialView={view}>
          {/* Below 760px: the filters on one line, then the view switch with Select and Add. */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-2 max-[759px]:w-full">
              <ShowingMenu options={showing.map(({ key, label, count }) => ({ key, label, count }))} current={chip.key} hrefs={Object.fromEntries(showing.map((c) => [c.key, href({ chip: c.key })]))} />
              {needsChip ? (
                <Link
                  href={href({ chip: chip.key === "needs-you" ? defaultChip : "needs-you" })}
                  aria-current={chip.key === "needs-you" ? "true" : undefined}
                  className={`inline-flex min-h-8 items-center rounded-full border px-3 text-[13px] font-semibold no-underline hover:no-underline max-[759px]:min-h-10 ${
                    chip.key === "needs-you" ? "border-accent bg-accent text-on-accent" : "border-border-strong bg-surface text-text hover:bg-surface-subtle"
                  }`}
                  data-testid="needs-you-filter"
                >
                  Needs you ({needsChip.count})
                </Link>
              ) : null}
            </div>
            <ViewSwitch />
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <ColumnsMenu />
              {bulk ? <SelectToggle /> : null}
              {addsCandidates ? <AddCandidateButton roleId={role.id} roleTitle={role.title} compact /> : null}
              {/* Below 760px, Import candidates is in the role's ⋯ menu. */}
              <span className="contents max-[759px]:hidden">{importButton}</span>
            </div>
          </div>
          <ViewPanes
            board={
              <LazyStageBoard
                roleTitle={role.title}
                columns={columns}
                stages={stages}
                tools={manages && role.status !== "filled" ? { roleId: role.id, open: role.openByStage, archived: role.archivedByStage } : undefined}
                cards={cards}
              />
            }
            list={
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
                personOf={personOf}
                rates={can(staff, "rating.set") && !chip.archived}
                bulk={bulk}
                profileQuery={profileQuery}
              />
                }
          />
        </ColumnsShell>
        </RowActionsProvider>
      )}
      <SavedMessage />
    </section>
  );
}
