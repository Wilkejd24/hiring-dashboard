import { actorFromSession, isAccessRefused } from "@/data/access";
import { listMessageTemplates } from "@/data/access/messages";
import { getRolePosts } from "@/data/access/role-posts";
import { getRole, ROLE_NOT_FOUND, type RolePage } from "@/data/access/roles";
import { formQuestionsOf, stepsOf } from "@/data/hiring/setup-definition";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import { formatDay } from "@/components/formatting/format";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { NotAvailable, RoleHeader } from "../role-header";
import { RoleDetailsForm } from "./role-details-form";
import { HiringTeamForm } from "./hiring-team-form";
import { HiringTeamLine } from "../hiring-team-line";
import { ReviewStep } from "./review-step";
import { SETUP_STEPS, stepFromParam } from "./setup-model";
import { setupProgress } from "./setup-progress";
import { OnlineApplicationsSection } from "./online-applications-section";
import { RoleHoldCard } from "./role-hold-card";
import { PreviewListing, StepFrame, StepList } from "./setup-steps";
import { StageEditor } from "./stage-editor";
import { StepsEditor } from "./steps-editor";
import { getScorecardItems } from "@/data/access/scorecards";
import { ScorecardItemsForm } from "./scorecard-items-form";
import { getRoleHold } from "@/data/access/records";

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
  const manages = can(staff, "role.manage");
  const editable = manages && role.status !== "filled";
  // Each is asked only of someone allowed it and only for the step that shows it; they are read at once.
  const [roleHold, rolePosts, scorecardItems, templates] = await Promise.all([
    // Story 6.6: the role's legal hold, for `record.manage` only (E06-REQ-07, 09).
    can(staff, "record.manage") ? getRoleHold(actorFromSession(staff), role.id) : null,
    editable ? getRolePosts(actorFromSession(staff), role.id) : null,
    step === 1 && manages ? getScorecardItems(actorFromSession(staff), role.id) : null,
    step === 3 && editable && can(staff, "message.send") ? listMessageTemplates(actorFromSession(staff)) : null,
  ]);
  // The line `/jobs` shows while the role has none of its own, offered as the field's placeholder.
  const writtenHook = rolePosts?.row?.written?.hook ?? null;

  const stages = role.currentVersion.definition.stages;
  const candidateSteps = stepsOf(role.currentVersion.definition);
  const questions = formQuestionsOf(role.currentVersion.definition);
  const { done, summaries } = setupProgress(role, stages, candidateSteps, questions);

  const holdCard = roleHold ? <RoleHoldCard hold={roleHold.hold} role={role} /> : null;

  const current = SETUP_STEPS[step - 1];
  const draft = role.status === "draft";

  return (
    <section className="flex flex-col gap-4">
      <RoleHeader role={role} tab="setup" manages={manages} decisionReadout={page.decisionReadout} sends={can(staff, "message.send")} />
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
                <OnlineApplicationsSection role={role} editable={editable} roleSavedAt={roleSavedAt} suggestions={page.listingSuggestions} writtenHook={writtenHook} />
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
