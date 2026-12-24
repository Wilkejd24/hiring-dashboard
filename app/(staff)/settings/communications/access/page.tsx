import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getCommunicationsAccess } from "@/src/access/communications-settings";
import type { CommunicationsOpenTo } from "@/src/communications/model";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../../refused";
import { SavedMessage } from "../../../roles/ui";
import { SettingHeading } from "../../setting-heading";
import { OpenTo } from "../open-to";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Who can use Communications · Settings" };

/** Story 22.1: who Communications is open to. `communications.manage` only. */
export default async function CommunicationsAccessPage() {
  const actor = actorFromSession(await requireStaffSession());
  let data: CommunicationsOpenTo;
  try {
    data = await getCommunicationsAccess(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <SettingHeading name="Who can use it">Who sees Communications in the menu and on Home.</SettingHeading>
      <OpenTo openTo={data} />
      <SavedMessage />
    </section>
  );
}
