import { formatPhone } from "@/src/core/phone";
import Link from "@/app/ui/link";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { APPLICATION_NOT_FOUND, getApplication, type ApplicationProfile } from "@/src/access/candidates";
import { listDocuments, listRemovedDocuments } from "@/src/access/documents";
import { getOnboarding } from "@/src/access/onboarding";
import { listInterviews, type InterviewsView } from "@/src/access/interviews";
import { listScorecards, type ScorecardView } from "@/src/access/scorecards";
import { aiDraftAvailable } from "@/src/access/writeups";
import { listContacts, listMessages, listMessageTemplates, listReplies } from "@/src/access/messages";
import { latestStageEntry } from "@/src/hiring/history";
import { stageLabelText } from "@/src/hiring/setup-definition";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { dayCount, formatChurchDate, formatDay, formatMonthYear, timeAgo } from "../../../../format";
import { Refused } from "../../../../refused";
import { NO_CONTACT_CHIP, OriginBadge, OutcomeBadge, StageName } from "../../../badges";
import { Avatar } from "@/app/ui/avatar";
import { Card } from "@/app/ui/card";
import { ratingLabel, voteBodies, voteBodyLabel, voteOutcomeLabel } from "@/src/hiring/model";
import { Calendar, Mail, Phone } from "@/app/ui/icons";
import { SavedMessage } from "../../../ui";
import { NotAvailable } from "../../role-header";
import { getApplicationNeedsYou } from "@/src/access/application-needs";
import { OFFERED_STAGE_NAME } from "@/src/hiring/needs-you";
import { NeedsYouLine } from "./needs-you-line";
import { GatedSection } from "./show-all-sections";
import { StageStrip } from "./stage-strip";
import { getRoleList } from "@/src/access/roles";
import { errorFields } from "@/src/core/log";
import { listFor } from "../../list-order";
import { ProfilePager } from "./profile-pager";
import { AnswersCard } from "./answers-card";
import { OverviewDocument } from "./overview-document";
import { ProfileTabs, type ProfileTab } from "./profile-tabs";
import { CommitteeCard } from "./committee-card";
import { DocumentsCard } from "./documents-card";
import { AddEmailButton, DetailsEditButton } from "./details-edit-button";
import { OnboardingSection } from "./onboarding-section";
import { OnboardingSubmissions } from "./onboarding-submissions";
import { ProfileActions } from "./profile-header";
import type { OfferedMove } from "./move-menu";
import { ActivityTimeline } from "./activity";
import { buildActivity } from "./activity-model";
import { NotesCard } from "./notes-card";
import { MarkMentionsSeen } from "./mark-mentions-seen";
import { InterviewsCard } from "./interviews-card";
import { RecordsCard } from "./records-card";
import { RatingControl } from "./rating-control";
import { StepsCard } from "./steps-card";
import { AssessmentsCard } from "./assessments-card";
import { OverviewAssessments } from "./overview-assessments";
import { UnarchiveButton } from "./archive-controls";
import { WriteupCard } from "./writeup-card";

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Story 14.5: what the one-click Confirm link in the "time requested" email says on the profile. */
const REQUEST_NOTICES: Record<string, string> = {
  confirmed: "Confirmed. The invites are sent.",
  confirmed_unread: "Confirmed. The invites are sent. Heads up: an interviewer's calendar couldn't be read.",
  confirmed_busy: "Confirmed. The invites are sent. Heads up: you or an interviewer already has something at that time.",
  request_expired: "That Confirm link has expired. Use the buttons on the interview below.",
  request_gone: "That request was already confirmed, changed or withdrawn. Check the interview below.",
  request_passed: "The requested time has passed. Offer other times below.",
  answer_waiting: "Your answer is saved. It books when everyone has confirmed.",
  answer_backup: "Saved. Everyone is asked about the backup time.",
  answer_reopened: "Saved. The candidate will pick a new time.",
  answer_unbooked: "Everyone confirmed, but it couldn't be booked. A scheduler can confirm it below.",
  request_answered: "An answer for that time is already recorded. Check the interview below.",
  request_wrong_user: "That Confirm link was sent to someone else. Use the buttons on the interview below.",
  request_forbidden: "You can't confirm interviews. Ask the hiring manager.",
  request_failed: "Couldn't confirm. Try the Confirm button on the interview below.",
  request_invalid: "That Confirm link isn't valid. Use the buttons on the interview below.",
};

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
  let app: ApplicationProfile | null;
  try {
    app = await getApplication(actorFromSession(staff), applicationId, roleId);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!app) return <NotAvailable message={APPLICATION_NOT_FOUND} />;
  // Epic 16 story 2: someone here only by invitation to interview gets the interviewer's controls, whatever their app role.
  const appRole = app.invitedOnly ? "interviewer" : staff.appRole;
  // Story 6.11: an archived candidate's profile stays readable; messages, steps and moves wait for Unarchive.
  const sends = can(appRole, "message.send") && !app.archived;
  const now = new Date();
  const manages = can(appRole, "candidate.manage");
  // Everything below depends only on `app`, so it is read at once, in parallel (each read is its own access check and
  // event, as before). Each database query is a round trip to Neon; reading these one after the other cost about a second.
  // The role read feeds Previous/Next (story 20) and, for the hiring manager, this candidate's Needs-you reasons.
  // Epic 16 story 2: an invited interviewer can't open the role itself, so there is nothing to page through.
  const roleRead = app.invitedOnly
    ? Promise.resolve(null)
    : getRoleList(actorFromSession(staff), app.role.id, now).catch((error: unknown) => {
        if (!isAccessRefused(error)) console.error("profile pager failed", errorFields(error));
        return null;
      });
  const [documents, removedFiles, messages, { contacts, lastContact, decisionTold }, templates, onboardingView, rolePage, interviews, replies, scorecards] = await Promise.all([
    listDocuments(actorFromSession(staff), app.id),
    can(appRole, "document.erase") ? listRemovedDocuments(actorFromSession(staff), app.id) : Promise.resolve([]),
    listMessages(actorFromSession(staff), app.id),
    listContacts(actorFromSession(staff), app.id, now),
    sends ? listMessageTemplates(actorFromSession(staff)) : Promise.resolve([]),
    // Story 8.1 (E08-REQ-08): a Hired application's start date, for the header and ⋯ More → Change start date.
    app.outcome === "hired" ? getOnboarding(actorFromSession(staff), app.id).catch(() => null) : Promise.resolve(null),
    roleRead,
    // Epic 14 (E14-REQ-18): the Interviews card, for users who may view the candidate.
    can(appRole, "candidate.view")
      ? listInterviews(actorFromSession(staff), app.id, now).catch((error: unknown): InterviewsView => {
          console.error("interviews list failed", errorFields(error));
          return { items: [], calendarDisconnected: false };
        })
      : Promise.resolve<InterviewsView>({ items: [], calendarDisconnected: false }),
    // Epic 16: the candidate's emailed replies. Opening the Activity tab is what marks them read.
    listReplies(actorFromSession(staff), app.id, one(search.tab) === "activity"),
    listScorecards(actorFromSession(staff), app.id, now).catch((error: unknown): Record<string, ScorecardView> => {
      console.error("scorecards list failed", errorFields(error));
      return {};
    }),
  ]);
  const moves = can(appRole, "application.move") && !app.archived;
  const archives = can(appRole, "candidate.archive");
  const rates = can(appRole, "rating.set");
  const first = firstName(app.person.name);
  // E07-REQ-32: the Needs-you reasons for the header (the hiring manager's view; none for an archived application).
  // The role read above already ran the same rules over the role's unarchived applications, with the same contact and
  // vote facts; only when it could not be read are this candidate's reasons read on their own.
  const reasons = !manages
    ? []
    : rolePage
      ? app.archived !== null
        ? []
        : (rolePage.needsYou[app.id] ?? [])
      : await getApplicationNeedsYou(
          actorFromSession(staff),
          app.id,
          app.role.id,
          {
            archived: app.archived !== null,
            outcome: app.outcome,
            rating: app.rating,
            noContact: lastContact?.noContact ?? false,
            votes: { committee: app.votes.committee, consistory: app.votes.consistory },
          },
          now,
        ).catch(() => []);
  const startDate = onboardingView?.startDate ?? null;
  const stageText = stageLabelText(app.stage);
  const candidate = { applicationId: app.id, name: app.person.name, firstName: first, stageText };
  // E02-UX-33: the ended header's actor is the newest history entry of that outcome.
  // Story 9.2 (E09-REQ-05, 06): who moved the candidate into this stage, and when.
  const stageSince = latestStageEntry(app.history);
  const decidedBy = app.outcome ? app.history.find((h) => h.kind === app!.outcome)?.actorName : null;
  const liveRole = app.role.status === "open" || app.role.status === "on_hold";
  const canReopen = moves && liveRole && (app.outcome === "declined" || app.outcome === "withdrew");
  // E07-REQ-17: ?open=message|note|move (and the older ?edit=details) open that dialog on load, for a user allowed to use it.
  const wanted = one(search.open) ?? (one(search.edit) === "details" ? "edit" : undefined);
  const initialOpen =
    wanted === "message" && sends && app.person.email
      ? "message"
      : wanted === "note" && can(appRole, "note.write_own") && !app.archived
        ? "note"
        : wanted === "move" && moves && !app.outcome
          ? "move"
          : wanted === "edit" && manages && !app.archived
            ? "edit"
            : null;
  const details = {
    applicationId: app.id,
    name: app.person.name,
    email: app.person.email ?? "",
    phone: app.person.phone ?? "",
    source: app.source ?? "",
  };

  // Story 20 (E07-REQ-116..118): Previous and Next step through the list the user came from (its Showing choice and
  // sort ride in the address); a bare address uses the role page's default order. The list is read through the same
  // role query the role page uses, so it carries the same permission check and access event.
  const listParams = { chip: one(search.chip), sort: one(search.sort), dir: one(search.dir) };
  let pager: { position: number; total: number; ids: { previous: string | null; next: string | null }; carried: typeof listParams } | null = null;
  if (rolePage) {
    const endedRole = rolePage.role.status === "filled" || rolePage.role.status === "closed";
    for (const carried of [listParams, {}] as (typeof listParams)[]) {
      const list = listFor(rolePage, endedRole, carried);
      const rows = list.rows;
      const at = rows.findIndex((r) => r.id === app.id);
      if (at >= 0) {
        // Carry what the list resolved to (an unknown choice or sort in the address falls back to the defaults).
        const resolved = {
          chip: list.chip.key !== list.defaultChip ? list.chip.key : undefined,
          sort: list.sort !== "stage" ? list.sort : undefined,
          dir: list.desc ? "desc" : undefined,
        };
        pager = { position: at + 1, total: rows.length, ids: { previous: rows[at - 1]?.id ?? null, next: rows[at + 1]?.id ?? null }, carried: resolved };
        break;
      }
    }
  }
  // A link inside the profile that stays on this candidate keeps the list the user came from (chip, sort, dir).
  const tabHref = (target: string, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(listParams)) if (v) q.set(k, v);
    q.set("tab", target);
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    return `?${q.toString()}`;
  };
  const pagerHref = (id: string | null) => {
    if (!id || !pager) return null;
    const q = new URLSearchParams();
    if (pager.carried.chip) q.set("chip", pager.carried.chip);
    if (pager.carried.sort) q.set("sort", pager.carried.sort);
    if (pager.carried.dir) q.set("dir", pager.carried.dir);
    // The neighbour opens on the tab shown here.
    if (tab !== "overview") q.set("tab", tab);
    const qs = q.toString();
    return `/roles/${app.role.id}/applications/${id}${qs ? `?${qs}` : ""}`;
  };
  const stageIndex = app.ownStages.findIndex((st) => st.id === app.stage.stageId);
  const stageCount = app.ownStages.length;
  // E07-REQ-115 / 32: the move a waiting vote offers, opened in the same reason dialog as Move ▾.
  const offeredStage = app.ownStages.find((st) => st.name.trim().toLowerCase() === OFFERED_STAGE_NAME && app.ownStages.indexOf(st) > stageIndex);
  const offer: OfferedMove | null =
    !moves || app.outcome
      ? null
      : app.votes.consistory?.outcome === "approved"
        ? { kind: "hire" }
        : app.votes.committee?.outcome === "recommended" && !app.votes.consistory && offeredStage
          ? { kind: "stage", stage: offeredStage }
          : null;
  const offerReason =
    offer?.kind === "hire" && app.votes.consistory
      ? `Consistory vote: Approved (${formatChurchDate(app.votes.consistory.decidedOn)}).`
      : app.votes.committee
        ? `Committee vote: Recommended (${formatChurchDate(app.votes.committee.decidedOn)}).`
        : "";
  // E07-REQ-27..30: a section shows once the stage reaches it, or when it holds data (an ended application shows what holds data).
  const showWriteup = stageIndex > 0 || app.writeup !== null;
  const showCommittee = (stageIndex > 0 && stageIndex >= stageCount - 4) || app.committeeFeedback.length > 0 || app.votes.entries.length > 0;
  const tab: ProfileTab = one(search.tab) === "application" ? "application" : one(search.tab) === "activity" ? "activity" : "overview";
  const writeupCard = (
    <WriteupCard
      applicationId={app.id}
      writeup={app.writeup}
      canWrite={can(appRole, "writeup.manage") && !app.archived}
      aiAvailable={aiDraftAvailable() && can(appRole, "writeup.manage") && !app.archived}
    />
  );
  const committeeCard = (
    <CommitteeCard
      applicationId={app.id}
      feedback={app.committeeFeedback}
      votes={app.votes}
      outcome={app.outcome}
      canFeedback={can(appRole, "committee_feedback.manage") && !app.archived}
      canVote={can(appRole, "vote.record") && !app.archived}
      canMove={moves}
      candidate={candidate}
      stages={app.ownStages}
      currentStageId={app.stage.stageId}
    />
  );

  // The phone action bar shows only when one of its buttons does (mirrors ProfileActions); the page pads for it only then.
  const actionBarShown = (moves && !app.outcome) || canReopen || (sends && Boolean(app.person.email)) || (can(appRole, "note.write_own") && !app.archived);
  return (
    <section className={`flex flex-col gap-4 min-[760px]:pb-0 ${actionBarShown ? "pb-[calc(6rem+var(--tabbar-h))]" : "pb-4"}`}>
      <div className="max-[759px]:-my-2 max-[759px]:flex max-[759px]:items-center max-[759px]:justify-between max-[759px]:gap-2">
        <p className="eyebrow max-[759px]:min-w-0">
          <Link href="/roles" className="underline underline-offset-4 max-[759px]:inline-flex max-[759px]:min-h-11 max-[759px]:items-center">
            Roles
          </Link>{" "}
          ›{" "}
          <Link href={`/roles/${app.role.id}`} className="underline underline-offset-4 max-[759px]:inline-flex max-[759px]:min-h-11 max-[759px]:items-center">
            {app.role.title}
          </Link>{" "}
          ›
        </p>
        {pager ? (
          <div className="min-[760px]:hidden">
            <ProfilePager compact position={pager.position} total={pager.total} previousHref={pagerHref(pager.ids.previous)} nextHref={pagerHref(pager.ids.next)} />
          </div>
        ) : null}
      </div>

      {app.archived ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-l-4 border-charcoal bg-alabaster px-3 py-2.5 text-sm"
          data-testid="archived-banner"
        >
          <span>
            <b>Archived.</b> Read-only until you unarchive. {app.person.name} and every application of theirs are hidden from candidate lists,
            search, the roles home and committee links. Archived {formatDay(app.archived.at)}
            {app.archived.byName ? ` by ${app.archived.byName}` : ""}. The purge date is unchanged.
          </span>
          {archives ? <UnarchiveButton applicationId={app.id} name={app.person.name} /> : null}
        </div>
      ) : null}

      {REQUEST_NOTICES[one(search.notice) ?? ""] ? (
        <div
          role="status"
          className="rounded-md border border-l-4 border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_12%,white)] px-3 py-2.5 text-sm"
          data-testid="request-notice"
        >
          {REQUEST_NOTICES[one(search.notice) ?? ""]}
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
          {manages && !app.archived ? <AddEmailButton /> : null}
        </div>
      )}

      <div className="relative rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-3" data-testid="profile-header">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          {/* Below 760px the facts run the card's full width under the avatar and name. */}
          <div className="flex min-w-0 items-start gap-4 max-[759px]:grid max-[759px]:w-full max-[759px]:grid-cols-[auto_minmax(0,1fr)] max-[759px]:gap-x-3 max-[759px]:gap-y-0 max-[759px]:items-start">
            <span className="max-[759px]:hidden min-[760px]:contents">
              <Avatar name={app.person.name} id={app.person.id} size={56} />
            </span>
            <span className="row-span-2 min-[760px]:hidden">
              <Avatar name={app.person.name} id={app.person.id} size={40} />
            </span>
            <div className="min-w-0 max-[759px]:contents">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 max-[759px]:contents">
                <h1 className="min-w-0 break-words max-[759px]:pr-12 max-[759px]:text-xl!">{app.person.name}</h1>
                <div className="max-[759px]:col-start-2 max-[759px]:mt-1">
                  <RatingControl applicationId={app.id} rating={app.rating} canRate={rates && !app.archived} />
                </div>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-muted max-[759px]:col-span-2 max-[759px]:mt-2 max-[759px]:gap-y-0">
                {app.outcome ? (
                  <>
                    <span data-testid="profile-outcome">
                      <OutcomeBadge outcome={app.outcome} detail={startDate ? `starts ${formatChurchDate(startDate)}` : undefined} />
                    </span>
                    <span data-testid="profile-decided">
                      at {stageText}
                      {app.decidedAt ? ` · ${formatDay(app.decidedAt)}` : ""}
                      {decidedBy ? ` by ${decidedBy}` : ""}
                    </span>
                  </>
                ) : (
                  <>
                    <span>{app.role.title} ·</span>
                    <b className="font-semibold text-text" data-testid="profile-stage">
                      <StageName stage={app.stage} />
                    </b>
                    {stageSince ? (
                      <>
                        <span aria-hidden="true" className="max-[759px]:hidden">
                          ·
                        </span>
                        <span data-testid="stage-since" className="max-[759px]:hidden">
                          {stageSince.moved ? `moved by ${stageSince.by}, ${timeAgo(stageSince.at, now)}` : `since ${formatDay(stageSince.at, now)}`}
                        </span>
                      </>
                    ) : null}
                  </>
                )}
                <span className="contents max-[759px]:hidden">
                  <OriginBadge origin={app.origin} />
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted max-[759px]:col-span-2 max-[759px]:gap-x-3 max-[759px]:gap-y-0" data-testid="profile-contact-line">
                {app.person.email ? (
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <Mail size={14} className="shrink-0 text-text-faint" />
                    <span className="break-all">{app.person.email}</span>
                  </span>
                ) : null}
                {app.person.phone ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone size={14} className="shrink-0 text-text-faint" />
                    {formatPhone(app.person.phone)}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1.5 max-[759px]:hidden">
                  <Calendar size={14} className="shrink-0 text-text-faint" />
                  {app.origin === "applied" ? "Applied" : "Added"} {formatDay(app.createdAt)}
                </span>
              </div>
              {app.outcome && app.outcomeReason ? (
                <p className="mt-2 text-sm max-[759px]:col-span-2" data-testid="profile-outcome-reason">
                  <span className="eyebrow">Reason</span> <q className="whitespace-pre-wrap break-words">{app.outcomeReason}</q>
                </p>
              ) : null}
              {app.keptInMind ? (
                <p className="mt-1 text-sm max-[759px]:col-span-2" data-testid="profile-kept">
                  <Link href="/keep-in-mind" className="font-semibold underline underline-offset-4">
                    Kept in mind
                  </Link>
                  {app.keptInMind.note ? <span className="break-words"> · {app.keptInMind.note}</span> : null}
                </p>
              ) : null}
              {lastContact ? (
                <p className={`mt-1 text-sm max-[759px]:col-span-2 ${reasons.some((r) => r.key === "no_reply") ? "max-[759px]:hidden" : ""}`} data-testid="profile-last-contact">
                  {lastContact.noContact ? (
                    <span className={NO_CONTACT_CHIP} data-testid="no-contact-flag">
                      <span aria-hidden="true">⚠ </span>No reply in {dayCount(lastContact.daysSinceContact)}
                    </span>
                  ) : (
                    <span className="text-text-muted">Last contact {formatChurchDate(lastContact.lastContactOn, now)}</span>
                  )}
                </p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-col items-end gap-2 max-[759px]:w-full">
            {/* Below 760px ⋯ More sits in the card's top corner. */}
            <div className="flex items-start gap-2 max-[759px]:absolute max-[759px]:top-4 max-[759px]:right-3">
          <ProfileActions
 mentionable={app.mentionable}
            applicationId={app.id}
            roleId={app.role.id}
            personId={app.person.id}
            name={app.person.name}
            candidate={candidate}
            applicationCount={app.otherApplications.length + 1}
            can={{
              move: moves && !app.outcome,
              reopen: canReopen,
              message: sends,
              note: can(appRole, "note.write_own") && !app.archived,
              edit: manages && !app.archived,
              records: can(appRole, "record.manage"),
              links: can(appRole, "share_link.manage"),
              archive: archives && !app.archived,
              delete: can(appRole, "candidate.delete"),
              startDate: can(appRole, "onboarding.manage") && !app.archived && app.outcome === "hired",
              interview: sends && !app.outcome,
              reuse: manages && !app.archived,
            }}
            kept={app.keptInMind}
            startDate={startDate}
            email={app.person.email}
            templates={templates}
            told={decisionTold}
            stages={app.ownStages}
            currentStageId={app.stage.stageId}
            setupVersion={app.setupVersion}
            currentSetupVersion={app.currentSetupVersion}
            details={details}
            versionLine={`Setup version ${app.setupVersion} · added ${formatDay(app.createdAt)}`}
            recordsPanel={
              can(appRole, "record.manage") ? <RecordsCard
                records={app.records}
                person={{ id: app.person.id, name: app.person.name }}
                roleId={app.role.id}
                canManage={!app.archived}
              /> : null
            }
            linksPanel={
              app.shareLinkLabels.length > 0 && can(appRole, "share_link.manage") ? (
                <ul className="flex flex-col gap-1.5 text-base" data-testid="profile-share-links">
                  {app.shareLinkLabels.map((label, i) => (
                    <li key={i} data-testid="profile-share-link">
                      {label}
                    </li>
                  ))}
                </ul>
              ) : null
            }
            otherPanel={
              app.otherApplications.length > 0 ? (
                <div data-testid="other-applications-list">
                  <ul>
                    {app.otherApplications.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-alabaster py-2 last:border-b-0">
                        <Link href={`/roles/${o.roleId}/applications/${o.id}`} className="font-semibold text-espresso underline underline-offset-4">
                          {o.roleTitle}
                        </Link>
                        <span className="flex items-center gap-2">
                          {o.outcome ? <OutcomeBadge outcome={o.outcome} /> : <span className="text-sm">{stageLabelText(o.stage)}</span>}
                          <span className="text-sm text-text-muted">{formatMonthYear(o.createdAt)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-sm text-text-muted">Details and contact info are shared. Notes, documents and history belong to each application.</p>
                </div>
              ) : null
            }
            initialOpen={initialOpen}
          />
            </div>
            {pager ? (
              <div className="max-[759px]:hidden">
                <ProfilePager position={pager.position} total={pager.total} previousHref={pagerHref(pager.ids.previous)} nextHref={pagerHref(pager.ids.next)} />
              </div>
            ) : null}
          </div>
        </div>
        <div className="mt-4 border-t border-divider pt-4 max-[759px]:mt-2 max-[759px]:pt-2">
          <StageStrip stages={app.ownStages} currentStageId={app.stage.stageId} />
        </div>
      </div>
      <NeedsYouLine
        reasons={reasons}
        roleId={app.role.id}
        overviewHref={tabHref("overview")}
        activityHref={tabHref("activity")}
        candidate={candidate}
        canMessage={sends && Boolean(app.person.email)}
        canSendDecisions={sends}
        offer={offer}
        offerReason={offerReason}
        />

      {one(search.notice) === "upload_failed" && tab !== "application" ? (
        <div role="alert" className="rounded-md border border-l-4 border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_12%,white)] px-3 py-2.5 text-sm" data-testid="upload-failed-notice">
          The resume wasn&apos;t attached. Upload it on the{" "}
          <Link href={tabHref("application", { notice: "upload_failed" })} scroll={false} className="font-semibold underline underline-offset-4">
            Application tab
          </Link>
          .
        </div>
      ) : null}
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
          <div className="flex flex-col gap-4 min-[1100px]:grid min-[1100px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] min-[1100px]:items-start min-[1100px]:gap-5">
            <div className="flex flex-col gap-4 min-[1100px]:col-start-1 min-[1100px]:row-span-2 min-[1100px]:row-start-1 min-[1280px]:row-span-1">
              <OverviewAssessments results={app.assessments} applicantName={app.person.name} />
              <OverviewDocument
                applicationId={app.id}
                documents={documents.filter((d) => !d.questionnaire)}
                applicantName={app.person.name}
                canManage={can(appRole, "document.manage") && !app.archived}
              />
              <AnswersCard formAnswers={app.formAnswers} steps={app.steps} testId="overview-answers" />
              <InterviewsCard
                view={interviews}
                scorecards={scorecards}
                offerActions={sends && !app.archived ? { applicationId: app.id, candidateName: app.person.name, hasEmail: Boolean(app.person.email), stageName: stageText } : null}
              />
              <NotesCard
                currentUserId={staff.userId}
                people={app.mentionable}
                notes={app.notes}
                canWrite={can(appRole, "note.write_own") && !app.archived}
                limit={3}
                allHref={tabHref("activity")}
              />
            </div>
            {/* Properties (E10-REQ-0703): its own column, so nothing scrolls under the sticky panel. */}
            <div className="flex flex-col gap-4 min-[1100px]:col-start-2 min-[1100px]:row-start-1 min-[1280px]:row-span-2 min-[1280px]:self-stretch">
              <Card
                data-testid="side-panel"
                className="min-[1280px]:sticky min-[1280px]:top-20 min-[1280px]:z-10"
                title={
                  <>
                    <span className="min-[1280px]:hidden">At a glance</span>
                    <span className="hidden min-[1280px]:inline">Properties</span>
                  </>
                }
              >
                <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
                  {/* Properties (E10-REQ-0703): these rows show from 1280px wide. */}
                  <dt className="hidden text-text-muted min-[1280px]:block">Stage</dt>
                  <dd className="hidden min-[1280px]:block">{stageText}</dd>
                  <dt className="hidden text-text-muted min-[1280px]:block">Rating</dt>
                  <dd className="hidden min-[1280px]:block">{app.rating ? ratingLabel(app.rating) : <span className="text-text-muted">No rating</span>}</dd>
                  <dt className="text-text-muted">Email</dt>
                  <dd className="break-all" data-testid="side-email">{app.person.email ?? <span className="text-text-muted">None</span>}</dd>
                  <dt className="text-text-muted">Phone</dt>
                  <dd>
                    <PhoneLines person={app.person.phone} given={app.contactPhone} />
                  </dd>
                  {app.address ? (
                    <>
                      <dt className="text-text-muted">Address</dt>
                      <dd className="break-words" data-testid="side-address">
                        {app.address.map((line, i) => (
                          <span key={i} className="block">
                            {line}
                          </span>
                        ))}
                      </dd>
                    </>
                  ) : null}
                  <dt className="text-text-muted">{app.origin === "applied" ? "Applied" : "Added"}</dt>
                  <dd data-testid="side-applied">
                    {formatDay(app.createdAt)} <span className="text-text-muted">· {dayCount(Math.max(0, Math.floor((now.getTime() - app.createdAt.getTime()) / 86_400_000)))} ago</span>
                  </dd>
                  <dt className="text-text-muted">Source</dt>
                  <dd>{app.source ?? <span className="text-text-muted">None</span>}</dd>
                  {app.votes.committee || app.votes.consistory ? (
                    <>
                      <dt className="hidden text-text-muted min-[1280px]:block">Votes</dt>
                      <dd className="hidden min-[1280px]:block">
                        {voteBodies
                          .filter((b) => app.votes[b])
                          .map((b) => `${voteBodyLabel(b)}: ${voteOutcomeLabel(app.votes[b]!.outcome)}`)
                          .join(" · ")}
                      </dd>
                    </>
                  ) : null}
                  {app.steps.some((v) => !v.later || v.candidateStepId) ? (
                    <>
                      <dt className="text-text-muted">Steps</dt>
                      <dd data-testid="side-steps">
                        {app.steps.filter((v) => v.state === "completed").length} of {app.steps.filter((v) => !v.later || v.candidateStepId).length} done
                      </dd>
                    </>
                  ) : null}
                </dl>
              </Card>
            </div>
            <div className="flex flex-col gap-4 empty:hidden min-[1100px]:col-start-2 min-[1100px]:row-start-2 min-[1280px]:col-start-1">
              {onboardingView ? (
                <OnboardingSection
                  view={onboardingView}
                  applicationId={app.id}
                  firstName={first}
                  userId={staff.userId}
                  canManage={can(appRole, "onboarding.manage")}
                  readOnly={app.archived !== null}
                />
              ) : null}
              {onboardingView && !app.invitedOnly ? <OnboardingSubmissions actor={actorFromSession(staff)} applicationId={app.id} /> : null}
              <GatedSection show={showWriteup}>{writeupCard}</GatedSection>
              <GatedSection show={showCommittee}>{committeeCard}</GatedSection>
            </div>
          </div>
        ) : null}

        {tab === "application" ? (
          <div className="flex flex-col gap-4 min-[760px]:grid min-[760px]:grid-cols-2 min-[760px]:items-start min-[760px]:gap-5">
            <div className="flex flex-col gap-4">
              <Card title="Details" data-testid="details-card" actions={manages && !app.archived ? <DetailsEditButton /> : null}>
                <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-base">
                  <dt className="text-sm text-text-muted">Email</dt>
                  <dd data-testid="details-email">{app.person.email ?? <span className="text-text-muted">None</span>}</dd>
                  <dt className="text-sm text-text-muted">Phone</dt>
                  <dd data-testid="details-phone">
                    <PhoneLines person={app.person.phone} given={app.contactPhone} />
                  </dd>
                  <dt className="text-sm text-text-muted">Address</dt>
                  <dd className="break-words" data-testid="details-address">
                    {app.address
                      ? app.address.map((line, i) => (
                          <span key={i} className="block">
                            {line}
                          </span>
                        ))
                      : <span className="text-text-muted">None</span>}
                  </dd>
                  <dt className="text-sm text-text-muted">Source</dt>
                  <dd>{app.source ?? <span className="text-text-muted">None</span>}</dd>
                </dl>
              </Card>
              <DocumentsCard
                applicationId={app.id}
                applicantName={app.person.name}
                documents={documents}
                removed={removedFiles}
                canManage={can(appRole, "document.manage") && !app.archived}
                resumeUploadFailed={one(search.notice) === "upload_failed"}
              />
              <AnswersCard formAnswers={app.formAnswers} testId="application-answers" />
            </div>
            <div className="flex flex-col gap-4">
              {app.steps.length > 0 || app.assessments.length > 0 || (can(appRole, "candidate_step.manage") && !app.archived) ? (
                <StepsCard
                  applicationId={app.id}
                  roleId={app.role.id}
                  steps={app.steps}
                  assessmentsPanel={
                    <AssessmentsCard
                      applicationId={app.id}
                      results={app.assessments}
                      canManage={can(appRole, "candidate_step.manage") && !app.archived}
                      firstName={first}
                    />
                  }
                  canManage={can(appRole, "candidate_step.manage") && !app.archived}
                  hasEmail={Boolean(app.person.email)}
                  closed={app.outcome !== null}
                  firstName={first}
                />
              ) : null}
            </div>
          </div>
        ) : null}

        {tab === "activity" ? (
          <ActivityTimeline
            applicationId={app.id}
            firstName={first}
            applied={app.origin === "applied"}
            currentUserId={staff.userId}
            people={app.mentionable}
            focusNoteId={one(search.note)}
            isAdmin={appRole === "admin"}
            notes={app.notes}
            messages={messages}
            contacts={contacts}
            replies={replies}
            history={app.history}
            steps={app.steps}
            canSend={sends}
            canSteps={can(appRole, "candidate_step.manage") && !app.archived}
            email={app.person.email}
            canWriteNotes={can(appRole, "note.write_own") && !app.archived}
            hasOutcome={app.outcome !== null}
            canSendWelcome={can(appRole, "onboarding.manage") && !app.archived && onboardingView !== null && onboardingView.status !== "cancelled" && onboardingView.hasEmail}
          />
        ) : null}
      </div>
      <SavedMessage />
      {app.unseenMention ? <MarkMentionsSeen applicationId={app.id} /> : null}
    </section>
  );
}

/** Story 15.1: the person's phone, and the one given on this application when it differs (the public form never changes the person). */
function PhoneLines({ person, given }: { person: string | null; given: string | null }) {
  const shown = person ?? given;
  if (!shown) return <span className="text-text-muted">None</span>;
  return (
    <>
      <span className="block">{formatPhone(shown)}</span>
      {person && given && given !== person ? (
        <span className="block text-sm text-text-muted" data-testid="phone-on-application">
          On this application: {formatPhone(given)}
        </span>
      ) : null}
    </>
  );
}
