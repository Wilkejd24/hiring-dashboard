import Link from "next/link";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { APPLICATION_NOT_FOUND, getApplication, type ApplicationProfile } from "@/src/access/candidates";
import { listDocuments } from "@/src/access/documents";
import { aiDraftAvailable } from "@/src/access/writeups";
import { listContacts, listMessages, listMessageTemplates } from "@/src/access/messages";
import { stageLabelText } from "@/src/hiring/setup-definition";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { dayCount, formatChurchDate, formatDay, formatMonthYear } from "../../../../format";
import { Refused } from "../../../../refused";
import { NO_CONTACT_CHIP, OriginBadge, OutcomeBadge, StageName } from "../../../badges";
import { SavedMessage } from "../../../ui";
import { NotAvailable } from "../../role-header";
import { CommitteeCard } from "./committee-card";
import { DocumentsCard } from "./documents-card";
import { EditDetailsButton } from "./edit-details-dialog";
import { HistoryCard } from "./history-card";
import { MoveMenu, ReopenButton } from "./move-menu";
import { MessagesCard } from "./messages-card";
import { NotesCard } from "./notes-card";
import { RecordsCard } from "./records-card";
import { RatingControl } from "./rating-control";
import { SafeguardChecklistCard } from "./safeguard-checklist-card";
import { StepsCard } from "./steps-card";
import { AssessmentsCard } from "./assessments-card";
import { ArchiveButton, DeleteButton, UnarchiveButton } from "./archive-controls";
import { WriteupCard } from "./writeup-card";

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * The candidate profile (E02-UX-31..37, 52..72): one application. The header
 * holds the rating control and Move ▾ (or Reopen…); the right column holds
 * the Writeup (story 3.1), Committee (story 3.4), Steps (story 4.3), Assessments (story 4.4), Messages (E05), Notes, then History. Documents (story 2.2) sit in the left column, order-2.
 */
export default async function CandidateProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ roleId: string; applicationId: string }>;
  searchParams: Promise<{ notice?: string | string[]; edit?: string | string[]; resume?: string | string[] }>;
}) {
  const { roleId, applicationId } = await params;
  const search = await searchParams;
  const staff = await requireStaffSession();
  let app: ApplicationProfile | null;
  try {
    app = await getApplication(actorFromSession(staff), applicationId, roleId);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!app) return <NotAvailable message={APPLICATION_NOT_FOUND} />;
  // Story 6.11: an archived candidate's profile stays readable; messages, steps and moves wait for Unarchive.
  const sends = can(staff.appRole, "message.send") && !app.archived;
  const now = new Date();
  const [documents, messages, { contacts, lastContact, decisionTold }, templates] = await Promise.all([
    listDocuments(actorFromSession(staff), app.id),
    listMessages(actorFromSession(staff), app.id),
    listContacts(actorFromSession(staff), app.id, now),
    sends ? listMessageTemplates(actorFromSession(staff)) : Promise.resolve([]),
  ]);
  const manages = can(staff.appRole, "candidate.manage");
  const moves = can(staff.appRole, "application.move") && !app.archived;
  const archives = can(staff.appRole, "candidate.archive");
  const rates = can(staff.appRole, "rating.set");
  const first = firstName(app.person.name);
  const stageText = stageLabelText(app.stage);
  const candidate = { applicationId: app.id, name: app.person.name, firstName: first, stageText };
  // E02-UX-33: the ended header's actor is the newest history entry of that outcome.
  const decidedBy = app.outcome ? app.history.find((h) => h.kind === app!.outcome)?.actorName : null;
  const liveRole = app.role.status === "open" || app.role.status === "on_hold";
  const canReopen = moves && liveRole && (app.outcome === "declined" || app.outcome === "withdrew");
  const details = {
    applicationId: app.id,
    name: app.person.name,
    email: app.person.email ?? "",
    phone: app.person.phone ?? "",
    source: app.source ?? "",
  };

  return (
    <section className="flex flex-col gap-4">
      <p className="eyebrow">
        <Link href="/roles" className="underline underline-offset-4">
          Roles
        </Link>{" "}
        ›{" "}
        <Link href={`/roles/${app.role.id}`} className="underline underline-offset-4">
          {app.role.title}
        </Link>{" "}
        ›
      </p>

      {app.archived ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-l-4 border-charcoal bg-alabaster px-3 py-2.5 text-sm"
          data-testid="archived-banner"
        >
          <span>
            <b>Archived.</b> {app.person.name} and every application of theirs are hidden from candidate lists, search, the roles home and
            committee links. Archived {formatDay(app.archived.at)}
            {app.archived.byName ? ` by ${app.archived.byName}` : ""}. The purge date is unchanged. Unarchive to make changes: messages,
            steps and stage moves are paused.
          </span>
          {archives ? <UnarchiveButton applicationId={app.id} name={app.person.name} /> : null}
        </div>
      ) : null}

      {one(search.notice) === "duplicate" ? (
        <div role="status" className="rounded-md border border-l-4 border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_12%,white)] px-3 py-2.5 text-sm" data-testid="duplicate-notice">
          {app.person.name} already has an application for {app.role.title}.
          {one(search.resume) === "not_attached" ? " The resume wasn't attached. Upload it below if you still need it." : null}
        </div>
      ) : null}

      {app.person.email ? null : (
        <div
          className="flex flex-wrap items-center gap-x-2 rounded-md border border-l-4 border-wheat border-l-[#a88f5c] bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,white)] px-3 py-2.5 text-sm"
          data-testid="no-email-warning"
        >
          <span>
            <span aria-hidden="true">⚠ </span>
            <b>No email address.</b> {first} can&apos;t get messages from the dashboard, and we can&apos;t check whether {first} already
            applied for another role.
          </span>
          {manages ? (
            <Link href={`/roles/${app.role.id}/applications/${app.id}?edit=details`} className="font-semibold underline underline-offset-4">
              Add email address
            </Link>
          ) : null}
        </div>
      )}

      <div className="rounded-lg border border-alabaster bg-white p-5" data-testid="profile-header">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-3xl">{app.person.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-base">
              {app.outcome ? (
                <>
                  <span data-testid="profile-outcome">
                    <OutcomeBadge outcome={app.outcome} />
                  </span>
                  <span className="text-sm text-[#6d6a66]" data-testid="profile-decided">
                    at {stageText}
                    {app.decidedAt ? ` · ${formatDay(app.decidedAt)}` : ""}
                    {decidedBy ? ` by ${decidedBy}` : ""}
                  </span>
                </>
              ) : (
                <>
                  <span className="eyebrow">Stage</span>
                  <b data-testid="profile-stage">
                    <StageName stage={app.stage} />
                  </b>
                </>
              )}
              <OriginBadge origin={app.origin} />
              <span className="text-sm text-[#6d6a66]" data-testid="profile-version">
                Setup version {app.setupVersion} · added {formatDay(app.createdAt)}
              </span>
            </div>
            {lastContact ? (
              <p className="mt-2 text-sm" data-testid="profile-last-contact">
                {lastContact.noContact ? (
                  <span className={NO_CONTACT_CHIP} data-testid="no-contact-flag">
                    <span aria-hidden="true">⚠ </span>No reply in {dayCount(lastContact.daysSinceContact)}
                  </span>
                ) : (
                  <span className="text-[#6d6a66]">Last contact {formatChurchDate(lastContact.lastContactOn, now)}</span>
                )}
              </p>
            ) : null}
            {app.outcome && app.outcomeReason ? (
              <p className="mt-2 text-base" data-testid="profile-outcome-reason">
                <span className="eyebrow">Reason</span>{" "}
                <q className="whitespace-pre-wrap break-words">{app.outcomeReason}</q>
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-start gap-2">
            {moves && !app.outcome ? (
              <MoveMenu
                candidate={candidate}
                stages={app.ownStages}
                currentStageId={app.stage.stageId}
                setupVersion={app.setupVersion}
                currentSetupVersion={app.currentSetupVersion}
              />
            ) : null}
            {canReopen ? <ReopenButton candidate={candidate} /> : null}
            {archives && !app.archived ? (
              <ArchiveButton applicationId={app.id} name={app.person.name} applicationCount={app.otherApplications.length + 1} />
            ) : null}
            {can(staff.appRole, "candidate.delete") ? (
              <DeleteButton applicationId={app.id} roleId={app.role.id} name={app.person.name} applicationCount={app.otherApplications.length + 1} />
            ) : null}
          </div>
        </div>
        {app.shareLinkLabels.length > 0 ? (
          <p className="mt-3 flex flex-wrap items-center gap-1.5 text-sm" data-testid="profile-share-links">
            <span className="eyebrow">On committee links</span>
            {app.shareLinkLabels.map((label, i) => (
              <span key={i} className="rounded-sm bg-alabaster px-2 py-0.5 text-xs font-semibold" data-testid="profile-share-link">
                {label}
              </span>
            ))}
          </p>
        ) : null}
        <div className="mt-4">
          <RatingControl applicationId={app.id} rating={app.rating} canRate={rates} />
        </div>
      </div>

      {/* E02-UX-31: two columns; below 760px the cards stack Writeup, Committee, Messages, Notes, Documents, Details, Other applications, History. */}
      <div className="flex flex-col gap-4 min-[760px]:grid min-[760px]:grid-cols-2 min-[760px]:items-start min-[760px]:gap-5">
        <div className="contents min-[760px]:flex min-[760px]:flex-col min-[760px]:gap-4">
          {app.checklist ? <SafeguardChecklistCard applicationId={app.id} checklist={app.checklist} canManage={manages && !app.outcome} /> : null}
          <div className="order-3 rounded-lg border border-alabaster bg-white p-5" data-testid="details-card">
            <div className="flex items-center justify-between gap-2">
              <h4 className="m-0">Details</h4>
              {manages ? (
                <EditDetailsButton key={one(search.edit) ?? "closed"} details={details} defaultOpen={one(search.edit) === "details"} />
              ) : null}
            </div>
            <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-base">
              <dt className="text-sm text-[#6d6a66]">Email</dt>
              <dd data-testid="details-email">{app.person.email ?? <span className="text-[#6d6a66]">None</span>}</dd>
              <dt className="text-sm text-[#6d6a66]">Phone</dt>
              <dd>{app.person.phone ?? <span className="text-[#6d6a66]">None</span>}</dd>
              <dt className="text-sm text-[#6d6a66]">Source</dt>
              <dd>{app.source ?? <span className="text-[#6d6a66]">None</span>}</dd>
            </dl>
          </div>

          <DocumentsCard
            applicationId={app.id}
            applicantName={app.person.name}
            documents={documents}
            canManage={can(staff.appRole, "document.manage")}
            resumeUploadFailed={one(search.notice) === "upload_failed"}
          />

          {app.otherApplications.length > 0 ? (
            <div className="order-4 rounded-lg border border-alabaster bg-white p-5" data-testid="other-applications">
              <h4>Other applications</h4>
              <ul className="mt-2">
                {app.otherApplications.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-alabaster py-2 last:border-b-0">
                    <Link href={`/roles/${o.roleId}/applications/${o.id}`} className="font-semibold text-espresso underline underline-offset-4">
                      {o.roleTitle}
                    </Link>
                    <span className="flex items-center gap-2">
                      {o.outcome ? <OutcomeBadge outcome={o.outcome} /> : <span className="text-sm">{stageLabelText(o.stage)}</span>}
                      <span className="text-sm text-[#6d6a66]">{formatMonthYear(o.createdAt)}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm text-[#6d6a66]">
                Details and contact info are shared. Notes, documents and history belong to each application.
              </p>
            </div>
          ) : null}

          <RecordsCard
            records={app.records}
            person={{ id: app.person.id, name: app.person.name }}
            roleId={app.role.id}
            canManage={can(staff.appRole, "record.manage")}
          />
        </div>
        <div className="contents min-[760px]:flex min-[760px]:flex-col min-[760px]:gap-4">
          <WriteupCard
            applicationId={app.id}
            writeup={app.writeup}
            canWrite={can(staff.appRole, "writeup.manage")}
            aiAvailable={aiDraftAvailable() && can(staff.appRole, "writeup.manage")}
          />
          <CommitteeCard
            applicationId={app.id}
            feedback={app.committeeFeedback}
            votes={app.votes}
            outcome={app.outcome}
            canFeedback={can(staff.appRole, "committee_feedback.manage")}
            canVote={can(staff.appRole, "vote.record")}
            canMove={moves}
            candidate={candidate}
            stages={app.ownStages}
            currentStageId={app.stage.stageId}
          />
          <StepsCard
            applicationId={app.id}
            steps={app.steps}
            formAnswers={app.formAnswers}
            canManage={can(staff.appRole, "candidate_step.manage") && !app.archived}
            hasEmail={Boolean(app.person.email)}
            closed={app.outcome !== null}
            firstName={first}
          />
          <AssessmentsCard applicationId={app.id} results={app.assessments} canManage={can(staff.appRole, "candidate_step.manage")} firstName={first} />
          <MessagesCard
            applicationId={app.id}
            messages={messages}
            contacts={contacts}
            hasOutcome={app.outcome !== null}
            decisionTold={decisionTold}
            currentUserId={staff.userId}
            isAdmin={staff.appRole === "admin"}
            templates={templates}
            canSend={sends}
            email={app.person.email}
            firstName={first}
          />
          <NotesCard
            applicationId={app.id}
            currentUserId={staff.userId}
            notes={app.notes}
            canWrite={can(staff.appRole, "note.write_own")}
          />
          <HistoryCard history={app.history} firstName={first} applied={app.origin === "applied"} />
        </div>
      </div>
      <SavedMessage />
    </section>
  );
}
