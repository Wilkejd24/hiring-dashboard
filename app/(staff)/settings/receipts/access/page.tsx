import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getReceiptsAccess } from "@/src/access/receipts-setup";
import type { ReceiptsOpenTo } from "@/src/receipts/model";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../../refused";
import { SavedMessage } from "../../../roles/ui";
import { SettingHeading } from "../../setting-heading";
import { OpenTo } from "../open-to";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Who can use Receipts · Settings" };

/** Story 21.1: who the receipt module is open to. `receipts.set_up` only. */
export default async function ReceiptsAccessPage() {
  const actor = actorFromSession(await requireStaffSession());
  let data: ReceiptsOpenTo;
  try {
    data = await getReceiptsAccess(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <SettingHeading name="Who can use it">Who sees Receipts in the menu and on Home.</SettingHeading>
      <OpenTo openTo={data} />
      <SavedMessage />
    </section>
  );
}
