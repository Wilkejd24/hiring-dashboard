import { actorFromSession, isAccessRefused } from "@/src/access";
import { getRole, ROLE_NOT_FOUND, type RolePage } from "@/src/access/roles";
import { roleStatusLabel } from "@/src/hiring/model";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { formatDay } from "../../../format";
import { Refused } from "../../../refused";
import { RoleStatusBadge } from "../../badges";
import { NotAvailable, RoleHeader } from "../role-header";
import { RoleDetailsForm } from "./role-details-form";
import { StageEditor } from "./stage-editor";

export const dynamic = "force-dynamic";

/** The Setup tab (E02-UX-06..15, 19b): role details, status, and the stage editor. */
export default async function RoleSetupPage({ params }: { params: Promise<{ roleId: string }> }) {
  const { roleId } = await params;
  const staff = await requireStaffSession();
  let page: RolePage | null;
  try {
    page = await getRole(actorFromSession(staff), roleId);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!page) return <NotAvailable message={ROLE_NOT_FOUND} />;
  const { role } = page;
  const manages = can(staff.appRole, "role.manage");
  const editable = manages && role.status !== "filled";

  return (
    <section className="flex flex-col gap-4">
      <RoleHeader role={role} tab="setup" manages={manages} />
      <div className="mt-2 grid gap-5 md:grid-cols-2">
        <div className="rounded-lg border border-alabaster bg-white p-5">
          <h4 className="mb-2">Role details</h4>
          {editable ? (
            <RoleDetailsForm role={{ id: role.id, title: role.title, ministerial: role.ministerial, worksWithMinors: role.worksWithMinors }} />
          ) : (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-base" data-testid="role-details-readonly">
              <dt className="eyebrow self-center">Title</dt>
              <dd>{role.title}</dd>
              <dt className="eyebrow self-center">Ministerial</dt>
              <dd>{role.ministerial ? "Yes" : "No"}</dd>
              <dt className="eyebrow self-center">Works with minors</dt>
              <dd>{role.worksWithMinors ? "Yes" : "No"}</dd>
            </dl>
          )}
          <hr className="my-5 border-alabaster" />
          <h4 className="mb-2">Status</h4>
          <p className="flex flex-wrap items-center gap-2 text-base">
            <RoleStatusBadge status={role.status} />
            {role.openedAt ? (
              <span className="text-sm text-[#6d6a66]">
                Opened {formatDay(role.openedAt)} · leaving Draft saved setup version 1
              </span>
            ) : (
              <span className="text-sm text-[#6d6a66]">
                {roleStatusLabel(role.status)}: opening the role saves its stages as setup version 1.
              </span>
            )}
          </p>
        </div>
        <div className="rounded-lg border border-alabaster bg-white p-5">
          <StageEditor
            roleId={role.id}
            status={role.status}
            version={role.currentVersion.version}
            definition={role.currentVersion.definition}
            openByStage={role.openOnCurrentVersionByStage}
            applicationCount={role.applicationCount}
            editable={editable}
          />
        </div>
      </div>
    </section>
  );
}
