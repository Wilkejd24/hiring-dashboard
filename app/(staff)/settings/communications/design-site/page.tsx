import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getDesignSite } from "@/data/access/communications-settings";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { SettingHeading } from "../../setting-heading";
import { DesignSite } from "../design-site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Design site · Settings" };

/** Story 22.2: the design team’s form. `communications.manage` only. */
export default async function DesignSitePage() {
  const actor = actorFromSession(await requireStaffSession());
  let data: string;
  try {
    data = await getDesignSite(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <SettingHeading name="Design site">Where the design team takes requests.</SettingHeading>
      <DesignSite url={data} />
      <SavedMessage />
    </section>
  );
}
