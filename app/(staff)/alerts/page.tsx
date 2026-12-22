import { actorFromSession, isAccessRefused } from "@/src/access";
import { getAlertSettings, type AlertSettings } from "@/src/access/applicant-alerts";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../refused";
import { AlertsForm } from "./alerts-form";

export const dynamic = "force-dynamic";

/** Epic 16 stories 1 and 7: each person's own new-applicant and mention emails. */
export default async function AlertsPage() {
  const staff = await requireStaffSession();
  let settings: AlertSettings;
  try {
    settings = await getAlertSettings(actorFromSession(staff));
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <h1>Email alerts</h1>
      <p className="max-w-xl text-base text-text-muted">
        When someone applies online, the role&rsquo;s hiring lead is emailed, plus team members who ask to be. With no hiring lead, hiring managers are.
      </p>
      <AlertsForm settings={settings} />
    </section>
  );
}
