import type { Metadata } from "next";
import { signOutAction } from "@/src/identity/actions";
import { can } from "@/src/identity/permissions";
import { appRoleLabel, getStaffSession, isLaunchChecked, requireStaffSession } from "@/src/identity/session";
import { settingsTabsFor } from "./settings/tabs";
import { HeaderMenu } from "./header-menu";
import { HeaderSearch } from "./header-search";
import { modulesFor } from "./modules";
import type { NavItem } from "./nav-items";
import { SessionKeepAlive } from "./session-keep-alive";
import { Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";
import { TopBar } from "./top-bar";

export const dynamic = "force-dynamic";

/** The tab's title for someone who takes no part in hiring; everyone else keeps the root one (story 19.1). */
export async function generateMetadata(): Promise<Metadata> {
  const staff = await getStaffSession();
  return staff && !can(staff.appRole, "candidate.view") ? { title: "Christ Community Church" } : {};
}

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaffSession();

  // Story 19.1: what is shown follows the permissions, never the role's name.
  const hiring = can(staff.appRole, "candidate.view");

  // Story 19.2: Home, then each module the viewer may use with its pages under it, then Settings. One Settings item
  // for anyone with a tab; it opens the first tab (E07-REQ-100, 104).
  const settingsTabs = settingsTabsFor(staff.appRole);
  // Both pages need `candidate.manage`, as their reads do.
  const hiringPages: NavItem[] = [
    { key: "today", href: "/today", label: "Today" },
    { key: "roles", href: "/roles", label: "Roles" },
    ...(can(staff.appRole, "candidate.manage")
      ? [
          { key: "reports" as const, href: "/reports", label: "Reports" },
          { key: "keep-in-mind" as const, href: "/keep-in-mind", label: "Keep in mind" },
        ]
      : []),
  ];
  const items: NavItem[] = [
    { key: "home", href: "/", label: "Home" },
    ...modulesFor(staff.appRole).map((m) => ({ key: m.key, href: m.href, label: m.title, pages: hiringPages })),
    ...(settingsTabs[0] ? [{ key: "settings" as const, href: settingsTabs[0].href, label: "Settings" }] : []),
  ];
  // Someone with Home only has nothing to switch between, so no tab bar (story 19.2).
  const tabbed = items.length > 1;

  return (
    // --tabbar-h is the phone tab bar's height plus the home-indicator inset (E10-REQ-0203).
    <div className={`min-h-dvh bg-bg ${tabbed ? "max-[759px]:[--tabbar-h:calc(64px_+_env(safe-area-inset-bottom))]" : "max-[759px]:[--tabbar-h:0px]"}`}>
      {isLaunchChecked() || !hiring ? null : (
        <div role="note" data-testid="test-data-banner" className="bg-warning-bg px-4 py-2 text-center text-sm font-semibold text-warning-text min-[760px]:px-6">
          <span className="min-[760px]:hidden">Test data only</span>
          <span className="hidden min-[760px]:inline">Test data only. Do not enter real applicant information until the launch check is done.</span>
        </div>
      )}
      <div className="min-[760px]:flex">
        <Sidebar items={items} />
        <div className="min-w-0 flex-1">
          <TopBar
            search={hiring ? <HeaderSearch /> : null}
            menu={<HeaderMenu userId={staff.userId} name={staff.name} roleLabel={appRoleLabel(staff.appRole)} signOut={signOutAction} hiring={hiring} />}
          />
          <SessionKeepAlive />
          <main className="mx-auto max-w-[1160px] px-4 py-6 max-[759px]:pb-[calc(var(--tabbar-h)+1.5rem)] min-[760px]:px-8 min-[760px]:py-8">{children}</main>
        </div>
      </div>
      {tabbed ? <TabBar items={items} /> : null}
    </div>
  );
}
