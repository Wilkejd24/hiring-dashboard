import { actorFromSession, isAccessRefused } from "@/src/access";
import { listMessageTemplates } from "@/src/access/messages";
import { getRolePosts } from "@/src/access/role-posts";
import { getRole, ROLE_NOT_FOUND, type RolePage } from "@/src/access/roles";
import Link from "@/app/ui/link";
import { JobMarkdown } from "@/app/ui/markdown";
import { churchDate } from "@/src/core/church-date";
import { publicHref } from "@/src/core/addresses";
import { applyByPassed, employmentTypeLabel, formatDate, formatPay, isListed, roleStatusLabel } from "@/src/hiring/model";
import { CARD_PHOTOS } from "@/src/hiring/card-photos";
import { formQuestionsOf, stepsOf } from "@/src/hiring/setup-definition";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { formatDay } from "../../../format";
import { Refused } from "../../../refused";
import { SavedMessage } from "../../ui";
import { NotAvailable, RoleHeader } from "../role-header";
import { OnlineApplicationsForm } from "./online-applications-form";
import { RoleDetailsForm } from "./role-details-form";
import { HiringTeamForm } from "./hiring-team-form";
import { HiringTeamLine } from "../hiring-team-line";
import { ReviewStep, type StepSummary } from "./review-step";
import { SETUP_STEPS, stepFromParam } from "./setup-model";
import { PreviewListing, StepFrame, StepList } from "./setup-steps";
import { StageEditor } from "./stage-editor";
import { StepsEditor } from "./steps-editor";
import { getScorecardItems } from "@/src/access/scorecards";
import { ScorecardItemsForm } from "./scorecard-items-form";
import { getRoleHold } from "@/src/access/records";
import { PlaceHoldButton, ReleaseHoldButton } from "../../../records/hold-controls";

export const dynamic = "force-dynamic";

/** The Setup tab in five steps (story 21, E07-REQ-119..128): Details, Application, Stages, Candidate steps, Review and open. Done marks come from the saved role. */
export default async function RoleSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ roleId: string }>;
  searchParams: Promise<{ step?: string | string[] }>;
}) {
  const { roleId } = await params;
  const step = stepFromParam((await searchParams).step);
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
  // What a copy of unsaved typing kept on a device is compared with: one older than this is offered, not restored.
  const roleSavedAt = role.updatedAt.getTime();
  const manages = can(staff.appRole, "role.manage");
  const editable = manages && role.status !== "filled";
  // Each is asked only of someone allowed it and only for the step that shows it; they are read at once.
  const [roleHold, rolePosts, scorecardItems, templates] = await Promise.all([
    // Story 6.6: the role's legal hold, for `record.manage` only (E06-REQ-07, 09).
    can(staff.appRole, "record.manage") ? getRoleHold(actorFromSession(staff), role.id) : null,
    editable ? getRolePosts(actorFromSession(staff), role.id) : null,
    step === 1 && manages ? getScorecardItems(actorFromSession(staff), role.id) : null,
    step === 3 && editable && can(staff.appRole, "message.send") ? listMessageTemplates(actorFromSession(staff)) : null,
  ]);
  // The line `/jobs` shows while the role has none of its own, offered as the field's placeholder.
  const writtenHook = rolePosts?.row?.written?.hook ?? null;

  const stages = role.currentVersion.definition.stages;
  const candidateSteps = stepsOf(role.currentVersion.definition);
  const questions = formQuestionsOf(role.currentVersion.definition);
  const applicationDone = !role.takesApplications || Boolean(role.publicDescription?.trim());
  const done = [role.title.trim().length > 0, applicationDone, stages.length >= 1, true, role.status !== "draft"];
  const yesNo = (v: boolean) => (v ? "Yes" : "No");
  const summaries: StepSummary[] = [
    {
      n: 1,
      name: SETUP_STEPS[0].name,
      summary: `${role.title} · Works with minors: ${yesNo(role.worksWithMinors)}`,
      done: done[0],
      required: true,
      missing: "Add a title.",
    },
    {
      n: 2,
      name: SETUP_STEPS[1].name,
      summary: `${role.takesApplications ? "Taking applications online" : "Not taking applications online"}${
        role.takesApplications ? (applicationDone ? " · public description added" : " · no public description yet") : ""
      } · ${questions.length} form ${questions.length === 1 ? "question" : "questions"}`,
      done: done[1],
      required: true,
      missing: "Add a public description, or turn off Take applications online.",
    },
    {
      n: 3,
      name: SETUP_STEPS[2].name,
      summary: stages.length > 0 ? stages.map((s) => s.name).join(" → ") : "No stages",
      done: done[2],
      required: true,
      missing: "Add at least one stage.",
    },
    {
      n: 4,
      name: SETUP_STEPS[3].name,
      summary: candidateSteps.length > 0 ? candidateSteps.map((s) => s.title).join(", ") : "None",
      done: done[3],
      required: false,
      missing: "",
    },
  ];

  const holdCard = roleHold ? (
          <div className="rounded-(--radius-lg) border border-border bg-surface-subtle p-4" data-testid="role-records">
            <h4 className="mb-1">Records</h4>
            {roleHold.hold ? (
              <>
                <p className="text-base" data-testid="role-hold-status">
                  <b>On legal hold</b>
                  <span className="text-sm text-text-muted">
                    {" "}
                    · placed {formatDay(roleHold.hold.placedAt)} by {roleHold.hold.placedByName}
                  </span>
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm" data-testid="role-hold-reason">
                  {roleHold.hold.reason}
                </p>
                <p className="mt-1 text-sm text-text-muted">No application in this role is purged while the hold is on.</p>
                <div className="mt-3">
                  <ReleaseHoldButton holdId={roleHold.hold.id} label="Release role hold…" />
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-text-muted">
                  A legal hold on the role keeps every application in it from being purged, until it is released.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <PlaceHoldButton scope="role" targetId={role.id} targetName={role.title} />
                  <Link href="/settings/records" className="text-sm font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
                    All records
                  </Link>
                </div>
              </>
            )}
          </div>
        ) : null;

  const current = SETUP_STEPS[step - 1];
  const draft = role.status === "draft";

  return (
    <section className="flex flex-col gap-4">
      <RoleHeader role={role} tab="setup" manages={manages} decisionReadout={page.decisionReadout} sends={can(staff.appRole, "message.send")} />
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-4 min-[1100px]:grid-cols-[16rem_minmax(0,1fr)] min-[1100px]:items-start">
        <StepList roleId={role.id} current={step} done={done} />
        <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="setup-step" data-step={step}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h4 className="outline-none" tabIndex={-1}>
              {current.name}
            </h4>
            {step === 2 || step === 5 ? <PreviewListing roleId={role.id} /> : null}
          </div>
          <StepFrame roleId={role.id} step={step} draft={draft} editable={editable}>
            {step === 1 ? (
<>
              {editable ? (
                <RoleDetailsForm roleSavedAt={roleSavedAt} role={{ id: role.id, title: role.title, worksWithMinors: role.worksWithMinors }} />
              ) : (
                <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-base" data-testid="role-details-readonly">
                  <dt className="eyebrow self-center">Title</dt>
                  <dd>{role.title}</dd>
                  <dt className="eyebrow self-center">Works with minors</dt>
                  <dd>{role.worksWithMinors ? "Yes" : "No"}</dd>
                </dl>
              )}
              <hr className="my-5 border-border" />
              {manages ? <HiringTeamForm roleId={role.id} team={page.team} staff={page.staff} /> : <HiringTeamLine team={page.team} />}
              {manages ? (
                <>
                  <hr className="my-5 border-border" />
                  <ScorecardItemsForm roleId={role.id} items={scorecardItems!} />
                </>
              ) : null}
              </>
            ) : null}
            {step === 2 ? (
              <div className="flex flex-col gap-5">
                <div data-testid="online-applications">
                  <p className="mb-3 text-sm" data-testid="listing-status">
                    {isListed(role, churchDate(new Date())) ? (
                      <>
                        Listed on the{" "}
                        <Link href={publicHref(`/jobs/${role.id}`)} className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
                          public jobs page
                        </Link>
                        . New applications come in as Applied.
                      </>
                    ) : applyByPassed(role, churchDate(new Date())) ? (
                      "Not listed: the apply-by date has passed."
                    ) : role.takesApplications ? (
                      `Not listed: the role is ${roleStatusLabel(role.status)}. It is listed only while Open.`
                    ) : (
                      "Not listed. Turn on online applications to list the role on the public jobs page while it is Open."
                    )}
                  </p>
                  {editable ? (
                    <OnlineApplicationsForm
                      roleSavedAt={roleSavedAt}
                      role={{
                        id: role.id,
                        publicDescription: role.publicDescription,
                        takesApplications: role.takesApplications,
                        department: role.department,
                        location: role.location,
                        employmentType: role.employmentType,
                        listingHook: role.listingHook,
                        cardPhoto: role.cardPhoto,
                        applyBy: role.applyBy,
                        payMin: role.payMin,
                        payMax: role.payMax,
                        payUnit: role.payUnit,
                      }}
                      suggestions={page.listingSuggestions}
                      writtenHook={writtenHook}
                    />
                  ) : (
                    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-base" data-testid="online-applications-readonly">
                      <dt className="eyebrow">Take applications online</dt>
                      <dd>{role.takesApplications ? "Yes" : "No"}</dd>
                      <dt className="eyebrow">Department</dt>
                      <dd>{role.department ?? <span className="text-text-muted">Not set</span>}</dd>
                      <dt className="eyebrow">Location</dt>
                      <dd>{role.location ?? <span className="text-text-muted">Not set</span>}</dd>
                      <dt className="eyebrow">Employment type</dt>
                      <dd>{employmentTypeLabel(role.employmentType) ?? <span className="text-text-muted">Not set</span>}</dd>
                      <dt className="eyebrow">One-line hook</dt>
                      <dd className="min-w-0 break-words">{role.listingHook ?? <span className="text-text-muted">Not set</span>}</dd>
                      <dt className="eyebrow">Card photo</dt>
                      <dd>{CARD_PHOTOS.find((c) => c.key === role.cardPhoto)?.label ?? <span className="text-text-muted">Chosen for you</span>}</dd>
                      <dt className="eyebrow">Apply by</dt>
                      <dd>{formatDate(role.applyBy) ?? <span className="text-text-muted">Not set</span>}</dd>
                      <dt className="eyebrow">Pay</dt>
                      <dd>{formatPay({ min: role.payMin, max: role.payMax, unit: role.payUnit }) ?? <span className="text-text-muted">Not set</span>}</dd>
                      <dt className="eyebrow">Public description</dt>
                      <dd className="min-w-0">{role.publicDescription ? <JobMarkdown source={role.publicDescription} /> : <span className="text-text-muted">None</span>}</dd>
                    </dl>
                  )}
                  <p className="mt-3 text-sm">
                    <Link href={publicHref(`/jobs/${role.id}`)} target="_blank" rel="noreferrer" className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4" data-testid="preview-job-page">
                      Preview the public job page
                    </Link>
                    <span className="text-text-muted"> (it shows applicants the page once the role is Open and takes applications)</span>
                  </p>
                </div>
                <hr className="border-border" />
                <StepsEditor
                  part="questions"
                  roleSavedAt={roleSavedAt}
                  roleId={role.id}
                  status={role.status}
                  version={role.currentVersion.version}
                  formQuestions={questions}
                  steps={candidateSteps}
                  applicationCount={role.applicationCount}
                  editable={editable}
                />
              </div>
            ) : null}
            {step === 3 ? (
              <StageEditor
                roleSavedAt={roleSavedAt}
                roleId={role.id}
                status={role.status}
                definition={role.currentVersion.definition}
                openByStage={role.openByStage}
                archivedByStage={role.archivedByStage}
                applicationCount={role.applicationCount}
                editable={editable}
                templates={templates ?? []}
              />
            ) : null}
            {step === 4 ? (
              <StepsEditor
                part="steps"
                roleSavedAt={roleSavedAt}
                roleId={role.id}
                status={role.status}
                version={role.currentVersion.version}
                formQuestions={questions}
                steps={candidateSteps}
                applicationCount={role.applicationCount}
                editable={editable}
              />
            ) : null}
            {step === 5 ? (
              <ReviewStep
                roleId={role.id}
                status={role.status}
                openedOn={role.openedAt ? formatDay(role.openedAt) : null}
                steps={summaries}
                canOpen={editable}
              >
                {holdCard}
              </ReviewStep>
            ) : null}
          </StepFrame>
        </div>
      </div>
      <SavedMessage />
    </section>
  );
}
