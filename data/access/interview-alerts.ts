import { fail, ok, type ActionResult } from "@/data/core/result";
import { dismissInterviewAlertTx, interviewAlertsTx, type InterviewAlerts } from "@/data/hiring/interview-alerts";
import { canSee, roleScopeTx } from "./role-limit";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Epic 14, story 14.4 (E14-REQ-31): the calendar alerts on Needs you through the
 * data access layer. Reading needs `candidate.manage` (Needs you is the hiring
 * manager's page); Dismiss needs it too. Audit (INV-9): `interview_alerts.listed`
 * with counts, `interview.alert_dismissed` with the interview and application
 * ids. Details hold ids and counts only.
 */

export type { InterviewAlerts };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALERT_GONE = "That alert is already gone.";

export async function listInterviewAlerts(actor: Actor | null): Promise<InterviewAlerts> {
  return withAccess(
    actor,
    {
      permission: "candidate.manage",
      action: "interview_alerts.listed",
      record: { type: "interview" },
      details: (r) => ({ reconnectNeeded: r.reconnectNeeded, changeCount: r.changes.length }),
    },
    async (tx, a) => {
      const scope = await roleScopeTx(tx, a);
      const alerts = await interviewAlertsTx(tx);
      return { ...alerts, changes: alerts.changes.filter((c) => canSee(scope, c.roleId, c.applicationId)) };
    },
  );
}

/** E14-REQ-31: "Dismiss" sets `google_change_dismissed_at`. Event `interview.alert_dismissed`. */
export async function dismissInterviewAlert(actor: Actor | null, interviewId: string, now: Date = new Date()): Promise<ActionResult<{ dismissed: true }>> {
  const refused = await permissionFirst<{ dismissed: true }>(actor, "candidate.manage", "interview.alert_dismissed", { type: "interview", id: UUID.test(interviewId) ? interviewId : undefined });
  if (refused) return refused;
  if (!UUID.test(interviewId)) return fail("not_found", ALERT_GONE);
  try {
    const done = await withAccess<{ applicationId: string } | null>(
      actor,
      {
        permission: "candidate.manage",
        action: "interview.alert_dismissed",
        record: { type: "interview", id: interviewId },
        details: (r) => ({ interviewId, applicationId: r.applicationId }),
      },
      (tx) => dismissInterviewAlertTx(tx, interviewId, now),
    );
    return done ? ok({ dismissed: true as const }) : fail("not_found", ALERT_GONE);
  } catch (error) {
    return hiringResult(error);
  }
}
