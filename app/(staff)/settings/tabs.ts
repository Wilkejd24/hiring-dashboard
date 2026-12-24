import { can, type Who } from "@/src/identity/permissions";

export type SettingsTabItem = { href: string; label: string };

/** The Settings tabs a person may open, in order (E07-REQ-101). Same permissions the pages already check. */
export function settingsTabsFor(appRole: Who): SettingsTabItem[] {
  return [
    ...(can(appRole, "message.send") ? [{ href: "/settings/templates", label: "Message templates" }] : []),
    ...(can(appRole, "role.manage") ? [{ href: "/settings/calendar", label: "Calendar" }] : []),
    ...(can(appRole, "role.manage") ? [{ href: "/settings/interviews", label: "Interviews" }] : []),
    ...(can(appRole, "onboarding.manage") ? [{ href: "/settings/onboarding", label: "Onboarding" }] : []),
    ...(can(appRole, "role.manage") ? [{ href: "/settings/website", label: "Website" }] : []),
    ...(can(appRole, "record.manage") ? [{ href: "/settings/records", label: "Records and holds" }] : []),
    ...(can(appRole, "receipts.set_up") ? [{ href: "/settings/receipts", label: "Receipts" }] : []),
    ...(can(appRole, "communications.manage") ? [{ href: "/settings/communications", label: "Communications" }] : []),
    ...(can(appRole, "portal.manage") ? [{ href: "/settings/home", label: "Home page" }] : []),
    ...(can(appRole, "user.manage") ? [{ href: "/settings/users", label: "Users" }] : []),
    ...(can(appRole, "access_log.read") ? [{ href: "/settings/access-log", label: "Access log" }] : []),
  ];
}
