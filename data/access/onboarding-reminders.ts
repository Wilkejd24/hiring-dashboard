import { recordSystemEvent, type SystemActor } from "./index";
import { churchDate } from "@/data/core/church-date";
import { errorFields } from "@/data/core/log";
import { fillInValues, fillTemplate, unfilledFillIns } from "@/data/comms/fill-ins";
import { activeWelcomeReminderTemplateTx, ensureWelcomeTemplateTx } from "@/data/comms/templates";
import { HiringInputError } from "@/data/hiring/errors";
import { claimReminderTx, dueRemindersTx, type DueReminder } from "@/data/hiring/onboarding-reminders";
import { formatLongDay } from "@/data/hiring/start-date";
import { getDb } from "@/data/platform/db";
import { emailLinkTx, type LinkEmail } from "./applicant";
import type { QueuedSystemMessage } from "./messages";

/**
 * The daily onboarding reminders as the `system` actor (story 8.7, E08-REQ-49..53, AD-E8-6, INV-9). The Worker's
 * one-minute tick calls `/internal/onboarding-reminders` once a day, at 08:07 church time. For each new hire who is due
 * one (7 or 2 days before the start date, Open tasks due by then, onboarding active, welcome sent), in its own
 * transaction: claim the reminder (the column that makes it go out at most once), issue a fresh private link and
 * record the email from the editable "Welcome reminder" template (kind `welcome_reminder`, the link kept out of the
 * stored copy). The email goes out after the transaction commits. A failed send stays Failed on the profile and is
 * not retried automatically; a template or address problem rolls the claim back so tomorrow's run tries again. One
 * hire failing never stops the rest. Never throws. Events hold ids and counts only.
 */

const REMINDER_ACTOR: SystemActor = { kind: "system", job: "onboarding_reminders" };

export type ReminderRun = { considered: number; sent: number; failed: number };

const REMINDER_SENDER = "Christ Community Church";

async function remind(due: DueReminder, now: Date): Promise<QueuedSystemMessage | null> {
  return getDb().transaction(async (tx) => {
    if (!(await claimReminderTx(tx, due.onboardingId, due.kind, now))) return null;
    await ensureWelcomeTemplateTx(tx);
    const template = await activeWelcomeReminderTemplateTx(tx);
    if (!template) throw new HiringInputError("welcome_reminder_template_missing", "No active Welcome reminder template.");
    const base = { personName: due.personName, roleTitle: due.roleTitle, senderName: REMINDER_SENDER, startDate: formatLongDay(due.startDate) };
    const subject = fillTemplate(template.subject, fillInValues(base));
    const stillOpen = unfilledFillIns(subject);
    const email: LinkEmail = {
      kind: "welcome_reminder",
      subject,
      body: (url) => {
        const body = fillTemplate(template.body, fillInValues({ ...base, welcomeLink: url }));
        stillOpen.push(...unfilledFillIns(body));
        return body;
      },
      actor: "system",
    };
    const sent = await emailLinkTx(tx, { applicationId: due.applicationId, roleTitle: due.roleTitle }, "welcome_reminder", email);
    if (!sent) throw new HiringInputError("no_email", "The person has no email address.");
    if (stillOpen.length > 0 || !template.body.includes("{welcome link}")) throw new HiringInputError("template_unfilled", "The Welcome reminder template can't be filled in.");
    return sent.queued;
  });
}

/** E08-REQ-49..53: runs the day's reminders; `now` is the run's clock. */
export async function runOnboardingReminders(now: Date = new Date()): Promise<ReminderRun> {
  const run: ReminderRun = { considered: 0, sent: 0, failed: 0 };
  let due: DueReminder[];
  try {
    due = await getDb().transaction((tx) => dueRemindersTx(tx, churchDate(now)));
  } catch (error) {
    console.error("onboarding_reminders.select_failed", errorFields(error));
    return run;
  }
  run.considered = due.length;
  for (const d of due) {
    try {
      const queued = await remind(d, now);
      if (!queued) continue;
      // After the commit (AD-25): the message is already recorded; a failed send shows Failed on the profile.
      const status = await queued.send();
      if (status === "sent") run.sent += 1;
      else run.failed += 1;
    } catch (error) {
      run.failed += 1;
      console.error("onboarding_reminders.failed", { kind: d.kind, ...errorFields(error) });
    }
  }
  if (run.considered > 0) {
    try {
      await getDb().transaction((tx) =>
        recordSystemEvent(tx, REMINDER_ACTOR, { action: "onboarding.reminders.run", record: { type: "onboarding_reminders", id: null }, details: { ...run } }),
      );
    } catch (error) {
      console.error("onboarding_reminders.event_failed", errorFields(error));
    }
  }
  return run;
}
