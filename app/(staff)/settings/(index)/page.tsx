import type { Metadata } from "next";
import { actorFromSession, assertAccess, isAccessRefused } from "@/data/access";
import { readSettingValues } from "@/data/access/settings-values";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { settingsFor } from "@/components/menu/settings-list";
import { SettingsIndex } from "../settings-index";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Settings" };

/** Story 19.7: every setting the viewer may open, by group, with what is set now. */
export default async function SettingsPage() {
  const staff = await requireStaffSession();
  const settings = settingsFor(staff);
  if (settings.length === 0) {
    // Someone with no setting holds none of these permissions, so asking for any one is refused and recorded.
    try {
      await assertAccess(actorFromSession(staff), { permission: "user.manage", action: "settings.viewed", record: { type: "settings" } });
    } catch (error) {
      if (!isAccessRefused(error)) throw error;
    }
    return <Refused />;
  }
  const values = await readSettingValues(staff, settings);
  return (
    <section className="flex flex-col gap-4">
      <h1>Settings</h1>
      <SettingsIndex settings={settings.map(({ group, href, name, line, words }) => ({ group, href, name, line, words, value: values[href] }))} />
    </section>
  );
}
