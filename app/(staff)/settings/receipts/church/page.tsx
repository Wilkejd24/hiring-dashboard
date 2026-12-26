import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getChurchSetup, type SavedPlace } from "@/data/access/receipts-setup";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { SettingHeading } from "../../setting-heading";
import { ChurchPlace } from "../church-place";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Church address · Settings" };

/** Story 21.3: the church's address. `receipts.set_up` only. */
export default async function ChurchAddressPage() {
  const actor = actorFromSession(await requireStaffSession());
  let church: SavedPlace | null;
  try {
    church = await getChurchSetup(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <SettingHeading name="Church address" />
      <ChurchPlace church={church} />
      <SavedMessage />
    </section>
  );
}
