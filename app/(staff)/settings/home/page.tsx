import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getPortalSettings } from "@/data/access/portal";
import { churchDate } from "@/data/core/church-date";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { Links } from "./links";
import { NoticeForm } from "./notice-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Home page · Settings" };

/** Story 19.3: the links and the pinned notice on the portal home. `portal.manage` only. */
export default async function HomePageSettings() {
  const actor = actorFromSession(await requireStaffSession());
  let data: Awaited<ReturnType<typeof getPortalSettings>>;
  try {
    data = await getPortalSettings(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h1>Home page</h1>
        <p className="max-w-[60ch] text-base">
          Everyone who signs in sees these links and the notice. Never put a password in a link or a notice.
        </p>
      </div>
      <NoticeForm notice={data.notice} today={churchDate(new Date())} />
      <Links links={data.links} />
      <SavedMessage />
    </section>
  );
}
