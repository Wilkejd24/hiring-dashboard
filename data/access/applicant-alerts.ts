import { messageEmail } from "@/data/comms/email-body";
import { staffBaseUrl } from "@/data/core/addresses";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import {
  alertSettingsTx,
  newApplicantTx,
  setAllAlertsTx,
  setMentionEmailsTx,
  setRoleAlertsTx,
  type AlertRecipient,
  type AlertSettings,
  type NewApplicant,
} from "@/data/hiring/applicant-alerts";
import { roleIdSchema } from "@/data/hiring/roles";
import { getDb, type Tx } from "@/data/platform/db";
import { sendEmail } from "@/data/platform/email";
import { assertAccess, COMMS_ACTOR, recordSystemEvent, withAccess, type Actor } from "./index";
import { canSee, roleScopeTx } from "./role-limit";
import { permissionFirst, ROLE_NOT_FOUND } from "./roles";

/**
 * Epic 16 story 1: the email staff get about a new online application, and each
 * person's own choices about it. Sent after the applicant's answer, so it never
 * fails or delays an application. Manual adds and imports send nothing.
 */

export type { AlertSettings };

/**
 * The hiring lead and the members who asked; with no lead, the hiring managers,
 * and with none of those, the admins. Only people who may see the role, and only
 * those who haven't turned alerts off (turning them off never widens the list).
 */
async function recipientsTx(tx: Tx, found: NewApplicant): Promise<AlertRecipient[]> {
  const maySee = async (people: AlertRecipient[]) => {
    const allowed: AlertRecipient[] = [];
    for (const p of people) if (canSee(await roleScopeTx(tx, p), found.roleId)) allowed.push(p);
    return allowed;
  };
  let fallback: AlertRecipient[] = [];
  if (!found.hasLead) {
    fallback = await maySee(found.hiringManagers);
    if (fallback.length === 0) fallback = found.admins;
  }
  const all = [...(await maySee(found.team)), ...fallback];
  return [...new Map(all.map((p) => [p.userId, p])).values()].filter((p) => p.alerts);
}

/**
 * One email per recipient, keyed to the application and the person so a retry
 * can't deliver twice. Never throws; logs ids and the error's kind only. Event
 * `applicant_alert.sent` with user ids and a count of failures.
 */
export async function sendNewApplicantAlerts(applicationId: string): Promise<void> {
  try {
    const base = staffBaseUrl();
    if (!base) {
      console.error("applicant_alert.failed", { applicationId, missing: "BETTER_AUTH_URL" });
      return;
    }
    const found = await getDb().transaction(async (tx) => {
      const applicant = await newApplicantTx(tx, applicationId);
      return applicant && { ...applicant, recipients: await recipientsTx(tx, applicant) };
    });
    if (!found || found.recipients.length === 0) return;

    const subject = `New applicant for ${found.roleTitle}`.replace(/\s+/g, " ");
    const body = [
      `${found.name} applied for ${found.roleTitle}.`,
      `Open their profile:\n${base}/roles/${found.roleId}/applications/${applicationId}`,
      `Change or turn off these emails:\n${base}/alerts`,
    ].join("\n\n");
    const sent: string[] = [];
    let failed = 0;
    for (const to of found.recipients) {
      try {
        await sendEmail({ ...messageEmail(to.email, subject, body), idempotencyKey: `applicant-alert:${applicationId}:${to.userId}` });
        sent.push(to.userId);
      } catch (error) {
        failed += 1;
        console.error("applicant_alert.send_failed", { applicationId, userId: to.userId, ...errorFields(error) });
      }
    }
    await getDb().transaction((tx) =>
      recordSystemEvent(tx, COMMS_ACTOR, {
        action: "applicant_alert.sent",
        record: { type: "application", id: applicationId },
        details: { applicationId, roleId: found.roleId, recipientUserIds: sent, failedCount: failed },
      }),
    );
  } catch (error) {
    console.error("applicant_alert.failed", { applicationId, ...errorFields(error) });
  }
}

/** The signed-in person's own choices; roles they may no longer see are left out. */
export async function getAlertSettings(actor: Actor | null): Promise<AlertSettings> {
  const a = await assertAccess(actor, { permission: "candidate.view", action: "alerts.viewed", record: { type: "user", id: actor?.kind === "user" ? actor.userId : undefined } });
  if (a.kind !== "user") throw new Error("alerts: not a staff user");
  return getDb().transaction(async (tx) => {
    const settings = await alertSettingsTx(tx, a.userId);
    const scope = await roleScopeTx(tx, a);
    return { ...settings, roles: settings.roles.filter((r) => canSee(scope, r.roleId)) };
  });
}

/** Turns every new-applicant email on or off for oneself. Event `alerts.changed`; no change records nothing. */
export async function setAllAlerts(actor: Actor | null, enabled: boolean): Promise<ActionResult<{ enabled: boolean }>> {
  const userId = actor?.kind === "user" ? actor.userId : null;
  const refused = await permissionFirst<{ enabled: boolean }>(actor, "candidate.view", "alerts.changed", { type: "user", id: userId ?? undefined });
  if (refused) return refused;
  await withAccess<{ enabled: boolean } | null>(
    actor,
    { permission: "candidate.view", action: "alerts.changed", record: { type: "user", id: userId }, details: (r) => ({ applicantAlerts: r.enabled }) },
    async (tx, a) => ((await setAllAlertsTx(tx, a.userId, enabled)) ? { enabled } : null),
  );
  return ok({ enabled });
}

/** Turns mention emails on or off for oneself (Epic 16 story 7). Event `alerts.changed`; no change records nothing. */
export async function setMentionEmails(actor: Actor | null, enabled: boolean): Promise<ActionResult<{ enabled: boolean }>> {
  const userId = actor?.kind === "user" ? actor.userId : null;
  const refused = await permissionFirst<{ enabled: boolean }>(actor, "candidate.view", "alerts.changed", { type: "user", id: userId ?? undefined });
  if (refused) return refused;
  await withAccess<{ enabled: boolean } | null>(
    actor,
    { permission: "candidate.view", action: "alerts.changed", record: { type: "user", id: userId }, details: (r) => ({ mentionEmails: r.enabled }) },
    async (tx, a) => ((await setMentionEmailsTx(tx, a.userId, enabled)) ? { enabled } : null),
  );
  return ok({ enabled });
}

/** A team member turns one role's emails on or off for themselves. The lead's follow the switch above. */
export async function setRoleAlerts(actor: Actor | null, roleId: string, on: boolean): Promise<ActionResult<{ on: boolean }>> {
  const refused = await permissionFirst<{ on: boolean }>(actor, "candidate.view", "alerts.changed", { type: "role", id: roleId });
  if (refused) return refused;
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  await withAccess<{ on: boolean } | null>(
    actor,
    { permission: "candidate.view", action: "alerts.changed", record: { type: "role", id: roleId }, details: (r) => ({ roleAlerts: r.on }) },
    async (tx, a) => ((await setRoleAlertsTx(tx, a.userId, roleId, on)) ? { on } : null),
  );
  return ok({ on });
}
