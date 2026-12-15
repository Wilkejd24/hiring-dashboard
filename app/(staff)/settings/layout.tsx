import { requireStaffSession } from "@/src/identity/session";
import { SettingsTabs } from "./settings-tabs";
import { settingsTabsFor } from "./tabs";

export const dynamic = "force-dynamic";

/** E07-REQ-101: one Settings page with a tab per admin area the user may open. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaffSession();
  const tabs = settingsTabsFor(staff.appRole);
  // No tab (an interviewer): show no strip; the page itself refuses and logs the refusal (INV-9).
  if (tabs.length === 0) return <>{children}</>;
  return (
    <div className="flex flex-col gap-8">
      <p className="eyebrow">Settings</p>
      <SettingsTabs tabs={tabs} />
      {children}
    </div>
  );
}
