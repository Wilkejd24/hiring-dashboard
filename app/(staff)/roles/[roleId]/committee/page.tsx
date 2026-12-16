import { actorFromSession, isAccessRefused } from "@/src/access";
import { getRole, ROLE_NOT_FOUND, type RolePage } from "@/src/access/roles";
import { listShareLinks } from "@/src/access/share-links";
import { acceptsCandidates, acceptsImport } from "@/src/hiring/model";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../../refused";
import { SavedMessage } from "../../ui";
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
  const canShare = can(staff.appRole, "share_link.manage") && acceptsCandidates(role.status);
  return (
    <section className="flex flex-col gap-4">
      <RoleHeader
        role={role}
        tab="committee"
        manages={can(staff.appRole, "role.manage")}
        decisionReadout={page.decisionReadout}
        sends={can(staff.appRole, "message.send")}
        canImport={can(staff.appRole, "candidate.import") && acceptsImport(role.status) && !ended}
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
          canManage={can(staff.appRole, "share_link.manage")}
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
