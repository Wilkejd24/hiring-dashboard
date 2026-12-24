import type { Metadata } from "next";
import Link from "@/app/ui/link";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getMovePage, type MovePage } from "@/src/access/receipts-move";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../../refused";
import { textButton } from "../../../roles/ui";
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
        <Link href="/settings/receipts" className={`${textButton} -ml-3 self-start`}>
          ← Receipt settings
        </Link>
        <h1>Move from the old app</h1>
        <p className="max-w-[60ch] text-base">
          Bring the receipts, trips and files from the old receipt app into the portal. The old app is not changed. You check everything before anything is moved.
        </p>
      </div>
      <Move people={data.people} openToEveryone={data.openToEveryone} counts={data.counts} />
    </section>
  );
}
