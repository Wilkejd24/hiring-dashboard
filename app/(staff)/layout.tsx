import { cookies } from "next/headers";
import { APPEARANCE_COOKIE, appearanceOf } from "@/src/core/appearance";
import { signOutAction } from "@/src/identity/actions";
import { can } from "@/src/identity/permissions";
import { appRoleLabel, isLaunchChecked, requireStaffSession } from "@/src/identity/session";
import { communicationsOpenTo } from "./communications-open";
import { settingsTabsFor } from "./settings/tabs";
import { receiptsOpenTo } from "./receipts-open";
import { financePage, receiptPages } from "./receipts/menu";
import { HeaderMenu } from "./header-menu";
import { HeaderSearch } from "./header-search";
import { modulesFor } from "./modules";
import { SectionColors } from "./section-colors";
import type { NavItem } from "./nav-items";
import { SessionKeepAlive } from "./session-keep-alive";
import { Sidebar } from "./sidebar";
import { outerTabs } from "./outer-tabs";
import { TabBar } from "./tab-bar";
import { TopBar } from "./top-bar";

export const dynamic = "force-dynamic";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaffSession();
  const appearance = appearanceOf((await cookies()).get(APPEARANCE_COOKIE)?.value);

  // Story 19.1: what is shown follows the permissions, never the role's name.
  const hiring = can(staff.appRole, "candidate.view");

  // Story 19.2: Home, then each module the viewer may use with its pages under it, then Settings. One Settings item
  // for anyone with a tab; it opens the first tab (E07-REQ-100, 104).
  const settingsTabs = settingsTabsFor(staff);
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
  // Story 20.2: Checklists and Good to know are the Settings pages that exist, for those who keep them.
  const onboardingPages: NavItem[] = [
    { key: "new-hires", href: "/onboarding", label: "New hires" },
    ...(can(staff.appRole, "onboarding.manage")
      ? [
          { key: "checklists" as const, href: "/settings/onboarding", label: "Checklists" },
          { key: "good-to-know" as const, href: "/settings/onboarding#good-to-know", label: "Good to know" },
        ]
      : []),
  ];
  // Story 22.1: This week and Calendar sit under Communications; My requests (story 22.3) is everyone's.
  const communicationPages: NavItem[] = [
    { key: "this-week", href: "/communications", label: "This week" },
    { key: "comms-calendar", href: "/communications/calendar", label: "Calendar" },
    // Story 22.2: for those who change the plan.
    ...(can(staff, "communications.manage") ? [{ key: "comms-todo" as const, href: "/communications/to-do", label: "To do" }] : []),
    { key: "my-requests", href: "/communications/requests", label: "My requests" },
  ];
  // Story 21.4: Finance is in the Receipts menu only for someone with finance access.
  const pagesOf = { hiring: hiringPages, onboarding: onboardingPages, receipts: can(staff, "receipts.finance") ? [...receiptPages, financePage] : receiptPages, communications: communicationPages };
  // Both "open to" rows are read at once.
  const [receipts, communications] = await Promise.all([receiptsOpenTo(), communicationsOpenTo()]);
  const items: NavItem[] = [
    { key: "home", href: "/", label: "Home" },
    ...modulesFor(staff, receipts, communications).map((m) => ({ key: m.key, href: m.href, label: m.title, pages: pagesOf[m.key] })),
    ...(settingsTabs[0] ? [{ key: "settings" as const, href: settingsTabs[0].href, label: "Settings" }] : []),
  ];
  // Someone with Home only has nothing to switch between, so no tab bar (story 19.2); Settings is in the top bar.
  const tabbed = outerTabs(items).length > 1;

  return (
    // --tabbar-h is the phone tab bar's height plus the home-indicator inset (E10-REQ-0203).
    <div className={`min-h-dvh bg-bg ${tabbed ? "max-[759px]:[--tabbar-h:calc(64px_+_env(safe-area-inset-bottom))]" : "max-[759px]:[--tabbar-h:0px]"}`}>
      <SectionColors appearance={appearance} />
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
            items={items}
            search={hiring ? <HeaderSearch /> : null}
            menu={<HeaderMenu userId={staff.userId} name={staff.name} roleLabel={appRoleLabel(staff.appRole)} signOut={signOutAction} hiring={hiring} appearance={appearance} />}
          />
          <SessionKeepAlive />
          <main className="mx-auto max-w-[1160px] px-4 py-6 max-[759px]:pb-[calc(var(--tabbar-h)+1.5rem)] min-[760px]:px-8 min-[760px]:py-8">{children}</main>
        </div>
      </div>
      {tabbed ? <TabBar items={items} userId={staff.userId} /> : null}
    </div>
  );
}
