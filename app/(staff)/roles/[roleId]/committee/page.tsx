import { actorFromSession, isAccessRefused } from "@/data/access";
import { getRole, ROLE_NOT_FOUND, type RolePage } from "@/data/access/roles";
import { listShareLinks } from "@/data/access/share-links";
import { acceptsCandidates, acceptsImport } from "@/data/hiring/model";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { NotAvailable, RoleHeader } from "../role-header";
import { ShareLinksCard } from "../share-links-card";

export const dynamic = "force-dynamic";

/**
 * Story 7.7 (E07-REQ-84..86): the role's Committee link tab. The links with
 * create, edit candidates and revoke, and each viewer's name once with their
 * open count, first open and last open. Everyone who sees the role reads it.
 */
export default async function CommitteeLinkTab({
  params,
  searchParams,
}: {
  params: Promise<{ roleId: string }>;
  searchParams: Promise<{ new?: string | string[] }>;
}) {
  const { roleId } = await params;
  const search = await searchParams;
  const staff = await requireStaffSession();
  const actor = actorFromSession(staff);
  let page: RolePage | null;
  try {
    page = await getRole(actor, roleId);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!page) return <NotAvailable message={ROLE_NOT_FOUND} />;
  const { role } = page;
  const links = role.status === "draft" ? null : await listShareLinks(actor, role.id);
  const ended = role.status === "filled" || role.status === "closed";
  const canShare = can(staff, "share_link.manage") && acceptsCandidates(role.status);
  return (
    <section className="flex flex-col gap-4">
      <RoleHeader
        role={role}
        tab="committee"
        manages={can(staff, "role.manage")}
        decisionReadout={page.decisionReadout}
        sends={can(staff, "message.send")}
        canImport={can(staff, "candidate.import") && acceptsImport(role.status) && !ended}
        canShare={canShare}
        waiting={page.decisionWaiting}
      />
      {links ? (
        <ShareLinksCard
          roleId={role.id}
          links={links.links}
          openedCount={links.openedCount}
          attachmentCount={role.attachmentCount}
          candidates={page.applications.filter((a) => a.outcome === null).map((a) => ({ id: a.id, name: a.name }))}
          roleCandidates={page.applications.map((a) => ({ id: a.id, name: a.name, outcome: a.outcome }))}
          canManage={can(staff, "share_link.manage")}
          shareable={acceptsCandidates(role.status)}
          openNew={(Array.isArray(search.new) ? search.new[0] : search.new) === "1"}
        />
      ) : (
        <p className="rounded-(--radius-lg) border border-border bg-surface px-5 py-6 text-sm shadow-card">Open the role to share candidates with the committee.</p>
      )}
      <SavedMessage />
    </section>
  );
}
