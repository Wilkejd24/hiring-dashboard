import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getMovePage, type MovePage } from "@/data/access/receipts-move";
import { requireStaffSession } from "@/data/identity/session";
import { financeInUse } from "@/components/menu/receipts-open";
import { Refused } from "@/components/display/refused";
import { Move } from "./move";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Move from the old app · Settings" };

/** Story 21.6: moving from the old receipt app. `receipts.move` (admins) only. */
export default async function MovePageRoute() {
  const actor = actorFromSession(await requireStaffSession());
  let data: MovePage;
  try {
    data = await getMovePage(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h2 className="m-0">Move from the old app</h2>
        <p className="max-w-[60ch] text-base">
          Bring the receipts, trips and files from the old receipt app into the portal. The old app is not changed. You check everything before anything is moved.
        </p>
      </div>
      <Move people={data.people} othersUse={data.othersUse} counts={data.counts} financeInUse={await financeInUse()} />
    </section>
  );
}
