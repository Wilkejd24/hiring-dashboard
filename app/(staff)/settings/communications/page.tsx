import { redirect } from "next/navigation";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { assertCommunicationsSetup } from "@/data/access/communications-settings";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";

export const dynamic = "force-dynamic";

/** The old address opens the first of Communications' settings (story 19.7). */
export default async function CommunicationsSettingsPage() {
  try {
    await assertCommunicationsSetup(actorFromSession(await requireStaffSession()));
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  redirect("/settings/communications/places");
}
