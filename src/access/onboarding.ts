import { fieldErrors } from "@/src/core/errors";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { assertNotArchivedTx } from "@/src/hiring/archive";
import { applicationIdSchema } from "@/src/hiring/candidates";
import {
  changeStartDateSchema,
  changeStartDateTx,
  getOnboardingTx,
  hirePrepTx,
  type HirePrep,
  type OnboardingSummary,
  type StartDateChange,
} from "@/src/hiring/onboarding";
import { getDb } from "@/src/platform/db";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertAccess, withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Onboarding through the data access layer (Epic 8, AD-4, INV-9). Story 8.1 holds the start date; stories 8.4 to 8.7
 * add the checklist, the welcome and the new hire's details here. Audit details hold ids, enums and counts only.
 * Until story 8.3's `onboarding.manage` is on main, changes use `application.move` (the same two roles).
 */

const CHANGE_ACTION = "onboarding.start_date_changed";

/**
 * E08-REQ-03, 04, 06: what the Hired dialog needs: the minors check, an earlier hire of the same person, the role's
 * status and how many applications a close-out would decline. A read for a user who may move applications; it
 * records no event of its own (the profile's `application.viewed` covers the view).
 */
export async function getHirePrep(actor: Actor | null, applicationId: string): Promise<ActionResult<HirePrep>> {
  const refused = await permissionFirst<HirePrep>(actor, "application.move", "application.viewed", { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const prep = await getDb().transaction((tx) => hirePrepTx(tx, applicationId));
  return prep ? ok(prep) : fail("not_found", APPLICATION_NOT_FOUND);
}

/**
 * E08-REQ-08: the start date the profile header shows. Needs `candidate.view`; no event of its own (the profile's
 * `application.viewed` covers the view). Null when the application has no onboarding.
 */
export async function getOnboardingSummary(actor: Actor | null, applicationId: string): Promise<OnboardingSummary | null> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  return getDb().transaction((tx) => getOnboardingTx(tx, applicationId));
}

/**
 * E08-REQ-07, 09, 55, 56: moves a Hired application's start date, with a reason. Event
 * `onboarding.start_date_changed` with `{applicationId, daysMoved}`; the same date records nothing. An archived
 * application is refused; a legal hold and the role's status do not matter.
 */
export async function changeStartDate(
  actor: Actor | null,
  applicationId: string,
  input: unknown,
): Promise<ActionResult<{ changed: boolean; startDate: string }>> {
  const record = { type: "application", id: applicationId };
  const refused = await permissionFirst<{ changed: boolean; startDate: string }>(actor, "application.move", CHANGE_ACTION, record);
  if (refused) return refused;
  const parsed = changeStartDateSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    let same: StartDateChange | null = null;
    const done = await withAccess<StartDateChange | null>(
      actor,
      { permission: "application.move", action: CHANGE_ACTION, record, details: (r) => ({ applicationId: r.applicationId, daysMoved: r.daysMoved }) },
      async (tx, a) => {
        await assertNotArchivedTx(tx, applicationId);
        const r = await changeStartDateTx(tx, applicationId, a.userId, parsed.data.startDate, parsed.data.reason);
        if (r && !r.changed) {
          same = r;
          return null;
        }
        return r;
      },
    );
    const value: StartDateChange | null = done ?? same;
    return value ? ok({ changed: value.changed, startDate: value.to }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}
