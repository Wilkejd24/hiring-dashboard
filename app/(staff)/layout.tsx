import type { Metadata } from "next";
import { signOutAction } from "@/src/identity/actions";
import Link from "@/app/ui/link";
import { can } from "@/src/identity/permissions";
import { appRoleLabel, getStaffSession, isLaunchChecked, requireStaffSession } from "@/src/identity/session";
import { settingsTabsFor } from "./settings/tabs";
import { HeaderMenu } from "./header-menu";
import { HeaderSearch } from "./header-search";
import type { NavItem } from "./nav-items";
import { SessionKeepAlive } from "./session-keep-alive";
import { ChurchMark } from "@/app/ui/church-mark";
import { Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";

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

  // One Settings item for anyone with a tab; it opens the first tab (E07-REQ-100, 104).
  const settingsTabs = settingsTabsFor(staff.appRole);
  const items: NavItem[] = [
    ...(hiring
      ? [
          { key: "needs-you" as const, href: "/", label: "Today" },
          { key: "roles" as const, href: "/roles", label: "Roles" },
        ]
      : [{ key: "home" as const, href: "/", label: "Home" }]),
    // Both pages need `candidate.manage`, as their reads do.
    ...(can(staff.appRole, "candidate.manage")
      ? [
          { key: "reports" as const, href: "/reports", label: "Reports" },
          { key: "keep-in-mind" as const, href: "/keep-in-mind", label: "Keep in mind" },
        ]
      : []),
    ...(settingsTabs[0] ? [{ key: "settings" as const, href: settingsTabs[0].href, label: "Settings" }] : []),
  ];

  return (
    // --tabbar-h is the phone tab bar's height plus the home-indicator inset (E10-REQ-0203).
    <div className="min-h-dvh bg-bg max-[759px]:[--tabbar-h:calc(64px_+_env(safe-area-inset-bottom))]">
      {isLaunchChecked() || !hiring ? null : (
        <div role="note" data-testid="test-data-banner" className="bg-warning-bg px-4 py-2 text-center text-sm font-semibold text-warning-text min-[760px]:px-6">
          <span className="min-[760px]:hidden">Test data only</span>
          <span className="hidden min-[760px]:inline">Test data only. Do not enter real applicant information until the launch check is done.</span>
        </div>
      )}
      <div className="min-[760px]:flex">
        <Sidebar items={items} hiring={hiring} />
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center gap-x-3 border-b border-border bg-surface px-4 min-[760px]:min-h-16 min-[760px]:px-8">
            <Link href="/" aria-label={hiring ? "Hiring dashboard home" : "Home"} className="mr-auto flex h-14 items-center min-[760px]:hidden">
              <ChurchMark size={32} />
            </Link>
            {hiring ? <HeaderSearch /> : null}
            <HeaderMenu userId={staff.userId} name={staff.name} roleLabel={appRoleLabel(staff.appRole)} signOut={signOutAction} hiring={hiring} />
          </header>
          <SessionKeepAlive />
          <main className="mx-auto max-w-[1160px] px-4 py-6 max-[759px]:pb-[calc(var(--tabbar-h)+1.5rem)] min-[760px]:px-8 min-[760px]:py-8">{children}</main>
        </div>
      </div>
      <TabBar items={items} search={hiring} />
    </div>
  );
}
