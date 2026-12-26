import { requireStaffSession } from "@/data/identity/session";
import { settingsFor } from "@/components/menu/settings-list";
import { SettingsFrame } from "./settings-frame";

export const dynamic = "force-dynamic";

/** E07-REQ-101, story 19.7: what surrounds each settings page. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaffSession();
  const settings = settingsFor(staff);
  // Nothing to open (an interviewer): no frame; the page itself refuses and logs the refusal (INV-9).
  if (settings.length === 0) return <>{children}</>;
  return <SettingsFrame settings={settings.map(({ group, href, name }) => ({ group, href, name }))}>{children}</SettingsFrame>;
}
