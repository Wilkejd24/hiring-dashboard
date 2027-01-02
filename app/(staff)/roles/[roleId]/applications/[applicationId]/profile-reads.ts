// Loads everything the profile shows beyond the application itself.

import type { ApplicationProfile } from "@/data/access/candidates";
import { getApplicationNeedsYou } from "@/data/access/application-needs";
import { listDocuments, listRemovedDocuments } from "@/data/access/documents";
import { listInterviews, type InterviewsView } from "@/data/access/interviews";
import { listContacts, listMessages, listMessageTemplates, listReplies } from "@/data/access/messages";
import { getOnboarding } from "@/data/access/onboarding-reads";
import type { getRoleListBeside } from "@/data/access/roles";
import { listScorecards, type ScorecardView } from "@/data/access/scorecards";
import { actorFromSession } from "@/data/access";
import { errorFields } from "@/data/core/log";
import { can } from "@/data/identity/permissions";
import type { requireStaffSession } from "@/data/identity/session";

type Who = Parameters<typeof can>[0];

export type ProfileData = Awaited<ReturnType<typeof readProfile>>;

export async function readProfile({
  app,
  staff,
  who,
  now,
  roleBeside,
  sends,
  manages,
  tab,
}: {
  app: ApplicationProfile;
  staff: Awaited<ReturnType<typeof requireStaffSession>>;
  who: Who;
  now: Date;
  roleBeside: ReturnType<typeof getRoleListBeside> | Promise<null>;
  sends: boolean;
  manages: boolean;
  /** The `tab` of the address. */
  tab: string | undefined;
}) {
  // Everything below depends only on `app`, so it is read at once, in parallel (each read is its own access check and
  // event, as before). Each database query is a round trip to Neon; reading these one after the other cost about a second.
  // The role read feeds Previous/Next (story 20) and, for the hiring manager, this candidate's Needs-you reasons.
  const [documents, removedFiles, messages, { contacts, lastContact, decisionTold, noMessage }, templates, onboardingView, rolePage, interviews, replies, scorecards] = await Promise.all([
    listDocuments(actorFromSession(staff), app.id),
    can(who, "document.erase") ? listRemovedDocuments(actorFromSession(staff), app.id) : Promise.resolve([]),
    listMessages(actorFromSession(staff), app.id),
    listContacts(actorFromSession(staff), app.id, now),
    sends ? listMessageTemplates(actorFromSession(staff)) : Promise.resolve([]),
    // Story 8.1 (E08-REQ-08): a Hired application's start date, for the header and ⋯ More → Change start date.
    app.outcome === "hired" && can(who, "onboarding.view") ? getOnboarding(actorFromSession(staff), app.id).catch(() => null) : Promise.resolve(null),
    roleBeside,
    // Epic 14 (E14-REQ-18): the Interviews card, for users who may view the candidate.
    can(who, "candidate.view")
      ? listInterviews(actorFromSession(staff), app.id, now).catch((error: unknown): InterviewsView => {
          console.error("interviews list failed", errorFields(error));
          return { items: [], calendarDisconnected: false };
        })
      : Promise.resolve<InterviewsView>({ items: [], calendarDisconnected: false }),
    // Epic 16: the candidate's emailed replies. Opening the Activity tab is what marks them read.
    listReplies(actorFromSession(staff), app.id, tab === "activity"),
    listScorecards(actorFromSession(staff), app.id, now).catch((error: unknown): Record<string, ScorecardView> => {
      console.error("scorecards list failed", errorFields(error));
      return {};
    }),
  ]);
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

  return { documents, removedFiles, messages, contacts, lastContact, decisionTold, noMessage, templates, onboardingView, rolePage, interviews, replies, scorecards, reasons };
}
