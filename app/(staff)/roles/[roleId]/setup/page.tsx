import { actorFromSession, isAccessRefused } from "@/src/access";
import { getRole, ROLE_NOT_FOUND, type RolePage } from "@/src/access/roles";
import Link from "next/link";
import { isListed, roleStatusLabel } from "@/src/hiring/model";
import { formQuestionsOf, stepsOf } from "@/src/hiring/setup-definition";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { formatDay } from "../../../format";
import { Refused } from "../../../refused";
import { RoleStatusBadge } from "../../badges";
import { SavedMessage } from "../../ui";
import { NotAvailable, RoleHeader } from "../role-header";
import { OnlineApplicationsForm } from "./online-applications-form";
import { RoleDetailsForm } from "./role-details-form";
import { StageEditor } from "./stage-editor";
import { StepsEditor } from "./steps-editor";
import { getRoleHold } from "@/src/access/records";
import { PlaceHoldButton, ReleaseHoldButton } from "../../../records/hold-controls";

export const dynamic = "force-dynamic";

/** The Setup tab (E02-UX-06..15, 19b): role details, status, the stage editor, online applications (E04-REQ-01) and the Steps editor (E04-REQ-22..24). */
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
  // Story 6.6: the role's legal hold, for `record.manage` only (E06-REQ-07, 09).
  const roleHold = can(staff.appRole, "record.manage") ? await getRoleHold(actorFromSession(staff), role.id) : null;

  return (
    <section className="flex flex-col gap-4">
      <RoleHeader role={role} tab="setup" manages={manages} decisionReadout={page.decisionReadout} sends={can(staff.appRole, "message.send")} />
      <div className="mt-2 grid gap-5 md:grid-cols-2 md:items-start">
        <div className="flex flex-col gap-5">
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
        <div className="rounded-lg border border-alabaster bg-white p-5" data-testid="online-applications">
          <h4 className="mb-1">Online applications</h4>
          <p className="mb-3 text-sm" data-testid="listing-status">
            {isListed(role) ? (
              <>
                Listed on the{" "}
                <Link href={`/jobs/${role.id}`} className="font-semibold underline underline-offset-4">
                  public jobs page
                </Link>
                . New applications come in as Applied.
              </>
            ) : role.takesApplications ? (
              `Not listed: the role is ${roleStatusLabel(role.status)}. It is listed only while Open.`
            ) : (
              "Not listed. Turn on online applications to list the role on the public jobs page while it is Open."
            )}
          </p>
          {editable ? (
            <OnlineApplicationsForm
              role={{ id: role.id, publicDescription: role.publicDescription, takesApplications: role.takesApplications }}
            />
          ) : (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-base" data-testid="online-applications-readonly">
              <dt className="eyebrow">Take applications online</dt>
              <dd>{role.takesApplications ? "Yes" : "No"}</dd>
              <dt className="eyebrow">Public description</dt>
              <dd className="whitespace-pre-wrap break-words">{role.publicDescription ?? <span className="text-[#6d6a66]">None</span>}</dd>
            </dl>
          )}
        </div>
        {roleHold ? (
          <div className="rounded-lg border border-alabaster bg-white p-5" data-testid="role-records">
            <h4 className="mb-1">Records</h4>
            {roleHold.hold ? (
              <>
                <p className="text-base" data-testid="role-hold-status">
                  <b>On legal hold</b>
                  <span className="text-sm text-[#6d6a66]">
                    {" "}
                    · placed {formatDay(roleHold.hold.placedAt)} by {roleHold.hold.placedByName}
                  </span>
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm" data-testid="role-hold-reason">
                  {roleHold.hold.reason}
                </p>
                <p className="mt-1 text-sm text-[#6d6a66]">No application in this role is purged while the hold is on.</p>
                <div className="mt-3">
                  <ReleaseHoldButton holdId={roleHold.hold.id} label="Release role hold…" />
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-[#6d6a66]">
                  A legal hold on the role keeps every application in it from being purged, until it is released.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <PlaceHoldButton scope="role" targetId={role.id} targetName={role.title} />
                  <Link href="/settings/records" className="text-sm font-semibold underline underline-offset-4">
                    All records
                  </Link>
                </div>
              </>
            )}
          </div>
        ) : null}
        </div>
        <div className="flex flex-col gap-5">
          <div className="rounded-lg border border-alabaster bg-white p-5">
            <StageEditor
              roleId={role.id}
              status={role.status}
              version={role.currentVersion.version}
              definition={role.currentVersion.definition}
              openByStage={role.openOnCurrentVersionByStage}
              archivedByStage={role.archivedOnCurrentVersionByStage}
              applicationCount={role.applicationCount}
              editable={editable}
            />
          </div>
          <div className="rounded-lg border border-alabaster bg-white p-5">
            <StepsEditor
              roleId={role.id}
              status={role.status}
              version={role.currentVersion.version}
              formQuestions={formQuestionsOf(role.currentVersion.definition)}
              steps={stepsOf(role.currentVersion.definition)}
              applicationCount={role.applicationCount}
              editable={editable}
            />
          </div>
        </div>
      </div>
      <SavedMessage />
    </section>
  );
}
