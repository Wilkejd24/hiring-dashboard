import { redirect } from "next/navigation";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { assertCommunicationsSetup } from "@/src/access/communications-settings";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../refused";

export const dynamic = "force-dynamic";

/** The old address opens the first of Communications' settings (story 19.7). */
export default async function CommunicationsSettingsPage() {
  try {
    await assertCommunicationsSetup(actorFromSession(await requireStaffSession()));
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  redirect("/settings/communications/access");
}
