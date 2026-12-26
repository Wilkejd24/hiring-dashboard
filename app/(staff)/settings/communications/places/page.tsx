import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getCommunicationPlaces } from "@/data/access/communications-settings";
import type { PlaceRule } from "@/data/communications/model";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { SettingHeading } from "../../setting-heading";
import { PlaceList } from "../places";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Places · Settings" };

/** Story 22.1: the places things go out and the weeks per level. `communications.manage` only. */
export default async function CommunicationPlacesPage() {
  const actor = actorFromSession(await requireStaffSession());
  let data: PlaceRule[];
  try {
    data = await getCommunicationPlaces(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <SettingHeading name="Places">Where things go out, and how many weeks each level gets. Changes apply to what you add or re-date from now on; what is already on the plan stays.</SettingHeading>
      <PlaceList places={data} />
      <SavedMessage />
    </section>
  );
}
