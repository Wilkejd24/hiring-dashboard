// What each server action is called with as Staff.

import { DEFAULT_DEADLINES } from "@/data/communications/deadlines";
import { accessFor } from "./helpers";
import { requestActions } from "./fixtures/staff-access-requests";
import { documentId, missing, real, staffId } from "./staff-access-ids";
import { timeOffActions } from "./staff-access-time-off";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

/** For each "use server" file: the arguments to call each export with as Staff, or why it is not a staff action. */
type Call = () => unknown[];
const A = () => real.applicationId;
const R = () => real.roleId;
const X = () => missing.id;
const AT = () => new Date().toISOString();
const APP = "app/(staff)";
const TASK = { title: "t", details: "", assigneeKind: "hire", assigneeUserId: "", hireTaskKind: "", dueDate: "2027-01-05" };
const PROFILE = `${APP}/roles/[roleId]/applications/[applicationId]`;
export const ACTIONS: Record<string, Record<string, Call> | "public" | "open"> = {
  "app/(review)/review/[linkId]/actions.ts": "public",
  "data/identity/actions.ts": "open",
  // Story 19.11: light or dark, for anyone signed in, in a cookie on their own browser. Checked below.
  [`${APP}/appearance-action.ts`]: "open",
  [`${APP}/alerts/actions.ts`]: { saveAlertsAction: () => [null, form({ enabled: "on", mentions: "on" })] },
  [`${APP}/keep-in-mind/actions.ts`]: {
    otherRoleOptionsAction: () => [A()],
    addToOtherRoleAction: () => [A(), { roleId: R(), reason: "x", files: true, answers: true, notes: true, endOriginal: false }],
    keepInMindAction: () => [A(), "note"],
    removeFromKeepInMindAction: () => [real.personId],
  },
  [`${APP}/my-calendar/actions.ts`]: { disconnectOwnCalendarAction: () => [] },
  // Story 20.3: Staff may call this, for their own tasks only. A task not given to them is refused and recorded.
  [`${APP}/my-tasks/actions.ts`]: { completeMyTaskAction: () => [X()] },
  // Story 26.4: Staff who run none are told an offboarding isn't there, and can't start one.
  [`${APP}/onboarding/leaving/start-actions.ts`]: { startChoicesAction: () => [], startAction: () => [{ personId: staffId, lastDay: "2027-01-14", runnerId: staffId, has: [] }] },
  [`${APP}/onboarding/leaving/[id]/actions.ts`]: {
    tickAction: () => [X(), X(), true],
    skipAction: () => [X(), X(), true],
    hadNoneAction: () => [X(), X()],
    addTaskAction: () => [X(), "know", { title: "t", details: "", who: "office", whoUserId: "", takesBack: "" }],
    editTaskAction: () => [X(), X(), { title: "t", details: "", who: "office", whoUserId: "", takesBack: "" }],
    lastDayAction: () => [X(), "2027-02-01"],
    runnerAction: () => [X(), staffId],
    emailToAction: () => [X(), null],
    endAction: () => [X()],
    showStepsAction: () => [X()],
  },
  [`${APP}/onboarding/[applicationId]/given-actions.ts`]: {
    tieAccountAction: () => [A(), staffId],
    addGivenAction: () => [A(), { label: "x", note: "" }],
    removeGivenAction: () => [A(), X()],
    untickTaskAction: () => [X()],
  },
  [`${APP}/onboarding/[applicationId]/actions.ts`]: { markAnswerReadAction: () => [{ applicationId: A(), question: "before", answeredAt: AT() }] },
  [`${APP}/needs-you/alert-actions.ts`]: { dismissInterviewAlertAction: () => [X()] },
  [`${APP}/records/actions.ts`]: {
    placeLegalHoldAction: () => [{ scope: "person", targetId: real.personId, reason: "x" }],
    releaseLegalHoldAction: () => [X()],
  },
  [`${PROFILE}/document-actions.ts`]: {
    documentLinkAction: () => [documentId, "inline"],
    removeDocumentAction: () => [documentId],
    eraseDocumentAction: () => [documentId],
  },
  [`${PROFILE}/interview-actions.ts`]: {
    loadScheduleDataAction: () => [A()],
    bookInterviewAction: () => [A(), {}],
    changeInterviewAction: () => [X(), {}],
    cancelInterviewAction: () => [X(), ""],
  },
  [`${PROFILE}/offer-actions.ts`]: {
    offerInterviewAction: () => [A(), {}],
    cancelOfferAction: () => [X(), ""],
    copySchedulingLinkAction: () => [X()],
    answerRequestAction: () => [X(), "confirmed"],
    replaceInterviewerAction: () => [X(), X(), X()],
    confirmRequestAction: () => [X()],
  },
  [`${PROFILE}/scorecard-actions.ts`]: { saveScorecardAction: () => [X(), {}] },
  [`${APP}/roles/[roleId]/boards/actions.ts`]: {
    markPostedAction: () => [R(), { boardKey: "indeed", postedOn: "2026-01-05", endsOn: "2026-02-05" }],
    markOtherPostedAction: () => [R(), { boardName: "Board", boardUrl: "https://example.org", postedOn: "2026-01-05", endsOn: "2026-02-05" }],
    editPostAction: () => [X(), { postedOn: "2026-01-05", endsOn: "2026-02-05" }],
    takeDownPostAction: () => [X()],
    undoPostAction: () => [X(), "posted"],
    savePostTextAction: () => [R(), "description", "text"],
  },
  [`${APP}/roles/[roleId]/bulk-actions.ts`]: {
    bulkMoveAction: () => [A(), { stageId: "interview", reason: "x" }],
    bulkDeclineAction: () => [A(), "x"],
    bulkSendAction: () => [A(), { messageId: X(), templateId: X() }],
    bulkDoneAction: () => [],
  },
  [`${APP}/roles/[roleId]/row-actions-server.ts`]: { openRowDialogAction: () => [R(), A(), "decline"] },
  [`${APP}/roles/[roleId]/setup/scorecard-actions.ts`]: { saveScorecardItemsAction: () => [R(), "Care\nCraft"] },
  [`${APP}/roles/[roleId]/setup/team-actions.ts`]: { saveRoleTeamAction: () => [null, form({ roleId: R(), leadId: staffId })] },
  [`${APP}/roles/role-actions.ts`]: {
    createRoleAction: () => [null, form({ title: "Made by staff" })],
    deleteDraftRoleAction: () => [R()],
    updateRoleAction: () => [null, form({ roleId: R(), title: "Renamed" })],
    updateRolePublicAction: () => [null, form({ roleId: R(), publicDescription: "x" })],
    changeRoleStatusAction: () => [null, form({ roleId: R(), to: "closed" })],
  },
  [`${APP}/roles/stage-actions.ts`]: { saveStagesAction: () => [R(), {}], changeStageAction: () => [R(), { kind: "add", name: "Extra" }] },
  [`${APP}/roles/candidate-actions.ts`]: {
    addCandidateAction: () => [null, form({ roleId: R(), name: "New Person", email: "new@example.org" })],
    updateApplicantAction: () => [null, form({ applicationId: A(), name: "Renamed" })],
    setArchivedAction: () => [A(), true],
    deleteCandidateAction: () => [A(), "Zebedee Quillfeather"],
  },
  [`${APP}/roles/note-actions.ts`]: { writeNoteAction: () => [A(), "a note"], replyToNoteAction: () => [X(), "a reply"], editNoteAction: () => [X(), "an edit"], markMentionsSeenAction: () => [A()] },
  [`${APP}/roles/writeup-actions.ts`]: { saveWriteupAction: () => [A(), { summary: "s", strengths: "", concerns: "", questions: "", baseVersion: 0 }], draftWriteupAction: () => [A()] },
  [`${APP}/roles/committee-actions.ts`]: {
    recordFeedbackAction: () => [A(), { receivedOn: "2026-01-05", source: "Board", body: "x" }],
    editFeedbackAction: () => [X(), { receivedOn: "2026-01-05", source: "Board", body: "x" }],
    recordVoteAction: () => [A(), { body: "committee", outcome: "approved", decidedOn: "2026-01-05", note: "", correctionReason: "" }],
  },
  [`${APP}/roles/rating-actions.ts`]: { setRatingAction: () => [A(), "yes"] },
  [`${APP}/roles/move-actions.ts`]: { moveAction: () => [A(), { kind: "decline", reason: "x" }], hirePrepAction: () => [A()] },
  [`${APP}/roles/no-message-actions.ts`]: { noMessageAction: () => [[A()]] },
  [`${APP}/roles/onboarding-actions.ts`]: {
    changeStartDateAction: () => [A(), { startDate: "2027-01-05", reason: "x" }],
    startOnboardingAction: () => [A(), { templateId: X() }],
    addOnboardingTaskAction: () => [A(), TASK],
    editOnboardingTaskAction: () => [X(), TASK],
    skipOnboardingTaskAction: () => [X(), { reason: "x" }],
    completeOnboardingTaskAction: () => [X(), {}],
    saveWelcomeDetailsAction: () => [A(), { arrivalTime: "09:00", place: "x", contactUserId: staffId, bring: "", schedule: [] }],
    sendWelcomeAction: () => [A()],
    cancelOnboardingAction: () => [A(), { reason: "x" }],
  },
  [`${APP}/roles/assessment-actions.ts`]: { recordAssessmentAction: () => [A(), "disc", {}] },
  [`${APP}/roles/message-actions.ts`]: {
    draftMessageAction: () => [A(), X()],
    sendMessageAction: () => [A(), { messageId: X(), templateId: null, kind: "other", subject: "s", body: "b" }],
    attachableFilesAction: () => [A()],
    rescheduleMessageAction: () => [X(), { date: "2027-01-05", time: "09:00" }],
    retryMessageAction: () => [X()],
    resendMessageAction: () => [X(), true],
    logContactAction: () => [A(), { contactedOn: "2026-01-05", way: "phone", note: "x", isDecision: false }],
    correctContactAction: () => [X(), { contactedOn: "2026-01-05", isDecision: false, reason: "x" }],
    sendDecisionBatchAction: () => [R(), { outcome: "declined", templateId: null, subject: "s", body: "b", recipients: [{ applicationId: A(), messageId: X() }] }],
    cancelMessageAction: () => [X()],
    sendNowAction: () => [X()],
    cancelBatchAction: () => [[X()], R()],
  },
  [`${APP}/roles/share-link-actions.ts`]: {
    createShareLinkAction: () => [R(), { label: "x", applicationIds: [A()] }],
    setShareLinkCandidatesAction: () => [X(), { add: [A()], remove: [] }],
    revokeShareLinkAction: () => [X()],
  },
  [`${APP}/roles/step-actions.ts`]: {
    saveStepsAction: () => [R(), {}],
    stepAction: () => ["send", A(), "step"],
    recordStepAction: () => [A(), "step", form({ kind: "intro_video", url: "https://example.org/v" })],
  },
  // Story 21.3: one's own trips and places, which Staff may use; closed with the module (receipts-mileage.test.ts).
  [`${APP}/receipts/mileage/actions.ts`]: "open",
  // Story 19.10: one's own progress through the walkthrough, which everyone may note and clear (getting-started.test.ts).
  [`${APP}/getting-started/actions.ts`]: "open",
  [`${APP}/settings/calendar/actions.ts`]: { saveSchedulingSettingsAction: () => [{}], disconnectCalendarAction: () => [] },
  // Story 22.1: changing the plan needs communications access, open or closed.
  [`${APP}/communications/actions.ts`]: {
    skipEventAction: () => ["1", true],
    updateItemAction: () => [X(), { title: "x", audience: "", level: 1, kind: "event", date: "2027-02-05", weeks: "", time: "", notes: "", ownerId: staffId }, { version: 1, moveDays: false }],
    deleteItemAction: () => [X(), 1],
    addPlaceAction: () => [X(), { placeId: X(), day: "2027-01-05" }],
    changePlaceAction: () => [X(), { state: "ready" }],
    removePlaceAction: () => [X()],
    moveDayAction: () => [X(), "2027-01-05", "2027-01-12"],
    takeOffAction: () => [X(), "2027-01-05"],
    markReadyAction: () => [[{ id: X(), version: 1 }]],
    addDesignToItemAction: () => [X()],
    addToPlanAction: () => [{ title: "x", places: [{ placeId: X(), days: ["2027-01-10"] }], notes: "", audience: "", eventId: "" }],
  },
  // Story 22.3: requests are everyone's once the module is open; here it is closed (communication-requests.test.ts).
  [`${APP}/communications/requests/actions.ts`]: requestActions(X),
  [`${APP}/settings/communications/actions.ts`]: {
    connectPlanningCenterAction: () => [{ id: "x", secret: "x" }],
    disconnectPlanningCenterAction: () => [],
    savePlaceAction: () => [X(), { name: "x", weekday: 0, spots: "1", inUse: true, weeks: ["1", "", "", "", ""] }],
    movePlaceAction: () => [X(), "up"],
    setDesignUrlAction: () => ["https://example.org"],
    saveDeadlinesAction: () => [DEFAULT_DEADLINES],
  },
  ...timeOffActions({ X, AT, staffId: () => staffId, otherId: () => real.id }),
  [`${APP}/settings/home/actions.ts`]: {
    savePortalLinkAction: () => [null, { place: "tool", name: "Made by staff", line: "", url: "https://example.org", icon: "link" }],
    deletePortalLinkAction: () => [X()],
    movePortalLinkAction: () => [X(), "up"],
    savePortalNoticeAction: () => [{ title: "Made by staff", line: "", lastDay: "" }],
    removePortalNoticeAction: () => [],
  },
  [`${APP}/settings/interviews/actions.ts`]: { saveInterviewTemplateAction: () => [null, {}], deleteInterviewTemplateAction: () => [X()] },
  [`${APP}/settings/onboarding/actions.ts`]: {
    saveGoodToKnowAction: () => [[{ question: "q", answer: "a" }], null],
    createTemplateAction: () => ["Made by staff", null],
    renameTemplateAction: () => [X(), "x", AT()],
    retireTemplateAction: () => [X(), AT()],
    restoreTemplateAction: () => [X(), AT()],
    addTaskAction: () => [X(), {}],
    updateTaskAction: () => [X(), {}, AT()],
    discardCompanyFileAction: () => [X()],
    removeTaskAction: () => [X()],
    moveTaskAction: () => [X(), "up"],
  },
  [`${APP}/settings/onboarding/(list)/job-actions.ts`]: { setStaffJobAction: () => ["office", staffId] },
  [`${APP}/settings/onboarding/offboarding/actions.ts`]: {
    addStepAction: () => ["know", { title: "Made by staff", details: "", who: "supervisor", whoUserId: "", takesBack: "" }],
    updateStepAction: () => [X(), { title: "Made by staff", details: "", who: "supervisor", whoUserId: "", takesBack: "" }],
    removeStepAction: () => [X()],
    moveStepAction: () => [X(), "up"],
  },
  [`${APP}/receipts/(mine)/check/[id]/actions.ts`]: {
    saveReceiptAction: () => [X(), { vendor: "Made by staff", date: "2027-01-01", total: "1.00", tax: "", tip: "", paymentMethod: "", cardLast4: "", purpose: "", paidBy: "own", splits: [], suggestedAccountId: null }],
    deleteReceiptAction: () => [X()],
    setReceiptPaidByAction: () => [X(), "own"],
    putBackReceiptAction: () => [X()],
    readReceiptAgainAction: () => [X()],
  },
  // Story 21.12: the person's own saved filters, which Staff may use; closed with the module (receipts-rest.test.ts).
  [`${APP}/receipts/(mine)/filter-actions.ts`]: "open",
  [`${APP}/receipts/hand-in/actions.ts`]: {
    handInAction: () => [{ receiptIds: [X()], tripIds: [], totalCents: 1 }],
    takeBackAction: () => [X()],
    setReceiptAccountAction: () => [X(), X()],
    handInMileageAction: () => [{ from: "", to: "", tripIds: [X()], totalCents: 1 }],
    emailReceiptsAction: () => [{ key: X(), receiptIds: [X()], totalCents: 1, summary: true, order: "date", mark: true }],
    emailMileageAction: () => [{ key: X(), from: "", to: "", tripIds: [X()], totalCents: 1 }],
    setMyReportEmailsAction: () => ["office@example.org"],
  },
  [`${APP}/receipts/finance/actions.ts`]: {
    markPaidBackAction: () => [X()],
    undoPaidBackAction: () => [X()],
    sendBackAction: () => [X(), X(), "x"],
  },
  [`${APP}/settings/receipts/actions.ts`]: {
    addAccountAction: () => [{ year: 2027, number: "1000", name: "x", group: "" }],
    renameAccountAction: () => [X(), { name: "x", group: "" }],
    setAccountRetiredAction: () => [X(), true],
    addChartYearAction: () => [{ year: 2027, copyFrom: null }],
    previewImportAction: () => [{ year: 2027, mode: "add", text: "1000 x" }],
    applyImportAction: () => [{ year: 2027, mode: "add", text: "1000 x", expected: "x" }],
    saveMileageRateAction: () => [null, { from: "2027-01-01", to: "", rate: "0.5" }],
    confirmMileageRateAction: () => [],
    setRateCheckMonthsAction: () => [3],
    searchChurchPlacesAction: () => ["chapel"],
    setChurchPlaceAction: () => [null],
    setChurchReportEmailsAction: () => ["office@example.org"],
  },
  [`${APP}/settings/templates/actions.ts`]: {
    createTemplateAction: () => [{ name: "n", kind: "other", subject: "s", body: "b" }],
    updateTemplateAction: () => [X(), { name: "n", kind: "other", subject: "s", body: "b" }, AT()],
    retireTemplateAction: () => [X(), AT()],
    restoreTemplateAction: () => [X(), AT()],
  },
  [`${APP}/settings/templates/automatic-actions.ts`]: {
    saveAutomaticEmailAction: () => ["application_received", { subject: "s", body: "b" }],
    resetAutomaticEmailAction: () => ["application_received"],
  },
  [`${APP}/settings/users/[id]/leaving-actions.ts`]: {
    handInForAction: () => [staffId, { count: 1, totalCents: 1 }],
    fillLeftReceiptAction: () => [staffId, X(), { accountId: "" }],
  },
  [`${APP}/settings/users/actions.ts`]: {
    addPeopleAction: () => [[{ email: "made@example.org", access: accessFor("admin") }]],
    updateUserAction: () => [staffId, { access: accessFor("admin"), was: accessFor("staff") }],
    inHandsAction: () => [staffId],
    setUserActiveAction: () => [null, form({ id: real.id, active: "false" })],
  },
  [`${APP}/settings/users/[id]/possession-actions.ts`]: { savePossessionAction: () => [staffId, { kind: "keys", state: "has" }] },
  [`${APP}/settings/users/welcome-actions.ts`]: { sendWelcomeAction: () => [null, form({ id: real.id })] },
  [`${APP}/today/actions.ts`]: {
    laterAction: () => [{ subject: "application", id: A(), kinds: ["answer_needed"] }, false],
    todayDialogAction: () => [A()],
  },
};
