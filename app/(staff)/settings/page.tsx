import { redirect } from "next/navigation";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../refused";
import { settingsTabsFor } from "./tabs";

export const dynamic = "force-dynamic";

/** /settings opens the first tab the user may use. */
export default async function SettingsHome() {
  const staff = await requireStaffSession();
  const first = settingsTabsFor(staff.appRole)[0];
  if (!first) return <Refused />;
  redirect(first.href);
}
