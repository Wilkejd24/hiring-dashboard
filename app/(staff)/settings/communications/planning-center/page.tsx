import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getPlanningCenterSetup, type PlanningCenterSetup } from "@/data/access/communications-calendar";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { SettingHeading } from "../../setting-heading";
import { PlanningCenter } from "../planning-center";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Planning Center · Settings" };

/** Story 22.9: connecting the church's calendar. `communications.connect` (admins) only. */
export default async function PlanningCenterPage() {
  const actor = actorFromSession(await requireStaffSession());
  let data: PlanningCenterSetup;
  try {
    data = await getPlanningCenterSetup(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <SettingHeading name="Planning Center">Brings its events into the Communications calendar. Nothing in Planning Center is ever changed.</SettingHeading>
      <PlanningCenter setup={data} />
      <SavedMessage />
    </section>
  );
}
