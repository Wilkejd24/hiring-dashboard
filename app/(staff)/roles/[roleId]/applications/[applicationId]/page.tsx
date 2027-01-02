import { actorFromSession, isAccessRefused } from "@/data/access";
import { APPLICATION_NOT_FOUND, getApplication, type ApplicationProfile } from "@/data/access/candidates";
import { getRoleListBeside } from "@/data/access/roles";
import { errorFields } from "@/data/core/log";
import { stageLabelText } from "@/data/hiring/setup-definition";
import { asInvited, can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import Link from "@/components/controls/link";
import { dayCount } from "@/components/formatting/format";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { NotAvailable } from "../../role-header";
import { ActivityTimeline } from "./activity";
import { buildActivity } from "./activity-model";
import { ApplicationTab } from "./application-tab";
import { MarkMentionsSeen } from "./mark-mentions-seen";
import { NeedsYouLine } from "./needs-you-line";
import { NoMessageLine } from "./no-message-line";
import { OverviewTab } from "./overview-tab";
import { ProfileHeader } from "./profile-header";
import { ProfileHeaderActions } from "./profile-header-actions";
import { listPosition } from "./profile-list-position";
import { ProfileNotices, UploadFailedNotice } from "./profile-notices";
import { offeredMove } from "./profile-offered-move";
import { ProfilePager } from "./profile-pager";
import { readProfile } from "./profile-reads";
import { ProfileTabs, type ProfileTab } from "./profile-tabs";
import { firstNameOf } from "@/data/core/first-name";

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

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
  searchParams: Promise<{ notice?: string | string[]; edit?: string | string[]; resume?: string | string[]; tab?: string | string[]; chip?: string | string[]; sort?: string | string[]; dir?: string | string[]; open?: string | string[]; note?: string | string[] }>;
}) {
  const { roleId, applicationId } = await params;
  const search = await searchParams;
  const staff = await requireStaffSession();
  const now = new Date();
  // Previous/Next's list, read beside the profile but kept (and recorded as viewed) only when the profile is shown to
  // someone who may open the role.
  const pageable = Promise.withResolvers<boolean>();
  const roleBeside = getRoleListBeside(actorFromSession(staff), roleId, pageable.promise, now).catch((error: unknown) => {
    if (!isAccessRefused(error)) console.error("profile pager failed", errorFields(error));
    return null;
  });
  let app: ApplicationProfile | null = null;
  try {
    app = await getApplication(actorFromSession(staff), applicationId, roleId);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  } finally {
    // Epic 16 story 2: an invited interviewer can't open the role itself, so there is nothing to page through.
    pageable.resolve(app !== null && !app.invitedOnly);
    if (!app) await roleBeside;
  }
  if (!app) return <NotAvailable message={APPLICATION_NOT_FOUND} />;
  // Epic 16 story 2: someone here only by invitation to interview gets the interviewer's controls, whatever their app role.
  const who = app.invitedOnly ? asInvited(staff) : staff;
  // Story 6.11: an archived candidate's profile stays readable; messages, steps and moves wait for Unarchive.
  const sends = can(who, "message.send") && !app.archived;
  const manages = can(who, "candidate.manage");
  const tab: ProfileTab = one(search.tab) === "application" ? "application" : one(search.tab) === "activity" ? "activity" : "overview";
  const data = await readProfile({ app, staff, who, now, roleBeside, sends, manages, tab: one(search.tab) });
  const { documents, removedFiles, messages, contacts, lastContact, decisionTold, noMessage, templates, onboardingView, rolePage, interviews, replies, scorecards, reasons } = data;
  const moves = can(who, "application.move") && !app.archived;
  const archives = can(who, "candidate.archive");
  const first = firstNameOf(app.person.name);
  const startDate = onboardingView?.startDate ?? null;
  const noReplyInBand = Boolean(lastContact?.noContact) && reasons.some((r) => r.key === "no_reply");
  const stageText = stageLabelText(app.stage);
  const candidate = { applicationId: app.id, name: app.person.name, firstName: first, stageText, noEmail: !app.person.email };
  const liveRole = app.role.status === "open" || app.role.status === "on_hold";
  const canReopen = moves && liveRole && (app.outcome === "declined" || app.outcome === "withdrew");
  // E07-REQ-17: ?open=message|note|move (and the older ?edit=details) open that dialog on load, for a user allowed to use it.
  const wanted = one(search.open) ?? (one(search.edit) === "details" ? "edit" : undefined);

  // Story 20 (E07-REQ-116..118): Previous and Next step through the list the user came from (its Showing choice and
  // sort ride in the address); a bare address uses the role page's default order. The list is read through the same
  // role query the role page uses, so it carries the same permission check and access event.
  const listParams = { chip: one(search.chip), sort: one(search.sort), dir: one(search.dir) };
  const { pager, tabHref, pagerHref } = listPosition({ app, rolePage, listParams, tab });
  const stageIndex = app.roleStages.findIndex((st) => st.id === app.stage.stageId);
  const { offer, offerReason } = offeredMove(app, moves, stageIndex);

  // The phone action bar shows only when one of its buttons does (mirrors ProfileActions); the page pads for it only then.
  const actionBarShown = (moves && !app.outcome) || canReopen || (sends && Boolean(app.person.email)) || (can(who, "note.write_own") && !app.archived);
  return (
    <section className={`flex flex-col gap-4 min-[760px]:pb-0 ${actionBarShown ? "pb-[calc(6rem+var(--tabbar-h))]" : "pb-4"}`}>
      <div className="-my-2 flex items-center justify-between gap-2">
        <p className="eyebrow min-w-0">
          <Link href="/roles" className="underline underline-offset-4 max-[759px]:inline-flex max-[759px]:min-h-11 max-[759px]:items-center">
            Roles
          </Link>{" "}
          ›{" "}
          <Link href={`/roles/${app.role.id}`} className="underline underline-offset-4 max-[759px]:inline-flex max-[759px]:min-h-11 max-[759px]:items-center">
            {app.role.title}
          </Link>
        </p>
        {pager ? <ProfilePager position={pager.position} total={pager.total} previousHref={pagerHref(pager.ids.previous)} nextHref={pagerHref(pager.ids.next)} /> : null}
      </div>

      <ProfileNotices app={app} first={first} manages={manages} archives={archives} notice={one(search.notice)} resume={one(search.resume)} />

      <ProfileHeader app={app} who={who} now={now} startDate={startDate} lastContact={lastContact} noReplyInBand={noReplyInBand}>
        <ProfileHeaderActions
          app={app}
          who={who}
          candidate={candidate}
          sends={sends}
          manages={manages}
          moves={moves}
          canReopen={canReopen}
          wanted={wanted}
          startDate={startDate}
          templates={templates}
          decisionTold={decisionTold}
          noMessage={noMessage !== null}
        />
      </ProfileHeader>
      {noMessage && !noMessage.onItsWay ? <NoMessageLine choice={noMessage} canSend={sends && Boolean(app.person.email)} /> : null}
      <NeedsYouLine
        declined={app.outcome === "declined"}
        reasons={reasons}
        roleId={app.role.id}
        overviewHref={tabHref("overview")}
        activityHref={tabHref("activity")}
        candidate={candidate}
        canMessage={sends && Boolean(app.person.email)}
        canSendDecisions={sends}
        canNote={can(who, "note.write_own") && !app.archived}
        canEdit={manages && !app.archived}
        noReplyDays={noReplyInBand && lastContact ? dayCount(lastContact.daysSinceContact) : null}
        offer={offer}
        offerReason={offerReason}
      />

      {one(search.notice) === "upload_failed" && tab !== "application" ? <UploadFailedNotice applicationTabHref={tabHref("application", { notice: "upload_failed" })} /> : null}
      <ProfileTabs
        selected={tab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "application", label: "Application" },
          { id: "activity", label: `Activity · ${buildActivity({ notes: app.notes, messages, contacts, history: app.history, replies }).length}` },
        ]}
      />
      <div id="profile-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex flex-col gap-4">
        {tab === "overview" ? (
          <OverviewTab
            app={app}
            who={who}
            currentUserId={staff.userId}
            now={now}
            documents={documents}
            interviews={interviews}
            scorecards={scorecards}
            onboardingView={onboardingView}
            sends={sends}
            moves={moves}
            first={first}
            stageText={stageText}
            candidate={candidate}
            stageIndex={stageIndex}
            tabHref={tabHref}
          />
        ) : null}

        {tab === "application" ? (
          <ApplicationTab
            app={app}
            who={who}
            manages={manages}
            first={first}
            documents={documents}
            removedFiles={removedFiles}
            resumeUploadFailed={one(search.notice) === "upload_failed"}
          />
        ) : null}

        {tab === "activity" ? (
          <ActivityTimeline
            applicationId={app.id}
            firstName={first}
            applied={app.origin === "applied"}
            currentUserId={staff.userId}
            people={app.mentionable}
            focusNoteId={one(search.note)}
            isAdmin={can(who, "contact.correct_any")}
            notes={app.notes}
            messages={messages}
            contacts={contacts}
            replies={replies}
            history={app.history}
            steps={app.steps}
            canSend={sends}
            canSteps={can(who, "candidate_step.manage") && !app.archived}
            email={app.person.email}
            canWriteNotes={can(who, "note.write_own") && !app.archived}
            hasOutcome={app.outcome !== null}
            canSendWelcome={can(who, "onboarding.manage") && !app.archived && onboardingView !== null && onboardingView.status !== "cancelled" && onboardingView.hasEmail}
          />
        ) : null}
      </div>
      <SavedMessage />
      {app.unseenMention ? <MarkMentionsSeen applicationId={app.id} /> : null}
    </section>
  );
}
