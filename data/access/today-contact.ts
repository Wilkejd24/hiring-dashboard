/** What a dialog opened from Today needs about one candidate. */

import { archiveStateTx } from "@/data/hiring/archive";
import { getApplicationTx } from "@/data/hiring/application-detail";
import { can } from "@/data/identity/permissions";
import { z } from "zod";
import { staffWhoSeeRoleTx } from "./role-limit";
import { withAccess, type Actor } from "./index";

export type TodayContact = { name: string; email: string; phone: string; source: string; mentionable: { userId: string; name: string }[] };

/**
 * What a dialog opened from Today needs about one candidate, read only when it
 * is opened. It does not count as opening the profile (no first-opened mark).
 */
export async function getTodayContact(actor: Actor | null, applicationId: string): Promise<TodayContact | null> {
  if (!z.uuid().safeParse(applicationId).success) return null;
  return withAccess<TodayContact | null>(
    actor,
    { permission: "candidate.view", action: "today.dialog_opened", record: { type: "application", id: applicationId }, details: {} },
    async (tx, a) => {
      const app = await getApplicationTx(tx, applicationId);
      if (!app || (await archiveStateTx(tx, app.person.id))) return null;
      const contact = can(a, "candidate.manage");
      return {
        name: app.person.name,
        email: contact ? (app.person.email ?? "") : "",
        phone: contact ? (app.person.phone ?? "") : "",
        source: contact ? (app.source ?? "") : "",
        mentionable: (await staffWhoSeeRoleTx(tx, app.role.id)).filter((p) => p.userId !== a.userId),
      };
    },
  );
}
