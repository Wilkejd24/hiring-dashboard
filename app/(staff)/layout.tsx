import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { APPEARANCE_COOKIE, appearanceOf } from "@/data/core/appearance";
import { actorFromSession } from "@/data/access";
import { seesLeaving } from "@/data/access/offboarding-nav";
import { publicHref } from "@/data/core/addresses";
import { staffAppMetadata } from "@/components/icons/staff-icon";
import { signOutAction } from "@/data/identity/actions";
import { can } from "@/data/identity/permissions";
import { isLaunchChecked, requireStaffSession } from "@/data/identity/session";
import { settingsFor, type SettingsGroupKey } from "@/components/menu/settings-list";
import { financePage, receiptPages } from "./receipts/menu";
import { FileOpener } from "@/components/files/file-opener";
import { UploadSender } from "./receipts/upload-sender";
import { HeaderMenu } from "@/components/frame/header-menu";
import { HeaderSearch } from "@/components/frame/header-search";
import { CodeAhead } from "@/components/page-changes/code-ahead";
import { HeldPages } from "@/components/page-changes/held-pages";
import { PageMotion } from "@/components/motion/motion";
import { MenuCountsReader } from "@/components/menu/menu-counts";
import { PageChangeStatus } from "@/components/page-changes/page-change-status";
import { PageStartsAtTop } from "@/components/page-changes/page-top";
import { MODULES } from "@/components/menu/modules";
import { SectionColors } from "@/components/appearance/section-colors";
import type { NavItem } from "@/components/menu/nav-items";
import { SessionKeepAlive } from "@/components/frame/session-keep-alive";
import { Sidebar } from "@/components/frame/sidebar";
import { outerTabs } from "@/components/menu/outer-tabs";
import { TabBar } from "@/components/frame/tab-bar";
import { TopBar } from "@/components/frame/top-bar";

export const dynamic = "force-dynamic";

export const metadata: Metadata = staffAppMetadata;

/** Story 19.21: the page reaches under the phone's status bar and home line, and leaves room for both itself. */
export const viewport: Viewport = { viewportFit: "cover" };

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaffSession();
  const appearance = appearanceOf((await cookies()).get(APPEARANCE_COOKIE)?.value);

  // Story 19.1: what is shown follows the permissions, never the role's name.
  const hiring = can(staff, "candidate.view");

  // Story 19.2: Home, then each module the viewer may use with its pages under it, then Settings, for anyone with a
  // setting (E07-REQ-100, 104). Story 19.7: a module's menu ends with its own settings, for those who have one.
  const settings = settingsFor(staff);
  const settingsEntry = (group: SettingsGroupKey, key: "hiring-settings" | "receipts-settings" | "comms-settings", label: string): NavItem[] => {
    const first = settings.find((s) => s.group === group);
    return first ? [{ key, href: first.href, label }] : [];
  };
  // Both pages need `candidate.manage`, as their reads do.
  const hiringPages: NavItem[] = [
    { key: "today", href: "/today", label: "Today" },
    { key: "roles", href: "/roles", label: "Roles" },
    ...(can(staff, "candidate.manage")
      ? [
          { key: "reports" as const, href: "/reports", label: "Reports" },
          { key: "keep-in-mind" as const, href: "/keep-in-mind", label: "Keep in mind" },
        ]
      : []),
    ...settingsEntry("hiring", "hiring-settings", "Hiring settings"),
  ];
  // A menu that can't tell says nothing of it, and the page still draws.
  const leaving = await seesLeaving(actorFromSession(staff)).catch(() => false);
  // Story 20.2: Checklists and Good to know are the Settings pages that exist, for those who keep them.
  const onboardingPages: NavItem[] = [
    // Story 26.5: only someone who may see a leaving is told that the page holds them.
    leaving ? { key: "new-hires", href: "/onboarding", label: "Starting and leaving", short: "People" } : { key: "new-hires", href: "/onboarding", label: "New hires" },
    ...(can(staff, "onboarding.manage")
      ? [
          { key: "checklists" as const, href: "/settings/onboarding", label: "Steps" },
          { key: "good-to-know" as const, href: "/settings/onboarding/good-to-know", label: "Good to know" },
        ]
      : []),
  ];
  // Story 22.1: This week and Calendar sit under Communications; Requests (story 22.8) is everyone's.
  const communicationPages: NavItem[] = [
    { key: "this-week", href: "/communications", label: "This week" },
    { key: "comms-calendar", href: "/communications/calendar", label: "Calendar" },
    { key: "my-requests", href: "/communications/requests", label: "Requests" },
    ...settingsEntry("communications", "comms-settings", "Communications settings"),
  ];
  // Story 21.4: Finance is in the Receipts menu only for someone with finance access.
  const receiptsPages = [...receiptPages, ...(can(staff, "receipts.finance") ? [financePage] : []), ...settingsEntry("receipts", "receipts-settings", "Receipts settings")];
  const pagesOf = { hiring: hiringPages, onboarding: onboardingPages, receipts: receiptsPages, communications: communicationPages };
  // Whoever runs an offboarding reaches it here, with the Onboarding module or without.
  const modules = MODULES.filter((m) => can(staff, m.permission) || (leaving && m.key === "onboarding"));
  // A module someone sets up without having it (finance access brings the receipt settings) has no menu entry, so its settings mark Settings.
  const closed = [...new Set(settings.map((s) => s.group))].filter((g) => g !== "portal" && !modules.some((m) => m.key === g));
  const items: NavItem[] = [
    { key: "home", href: "/", label: "Home" },
    ...modules.map((m) => ({ key: m.key, href: m.href, label: m.title, pages: pagesOf[m.key] })),
    ...(settings.length ? [{ key: "settings" as const, href: "/settings", label: "Settings", also: closed }] : []),
  ];
  // Someone with Home only has nothing to switch between, so no tab bar (story 19.2); Settings is in the top bar.
  const tabbed = outerTabs(items).length > 1;

  return (
    // --tabbar-h is the phone tab bar's height plus the home-indicator inset (E10-REQ-0203).
    <div data-staff className={`app-frame min-h-dvh bg-bg pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] ${tabbed ? "max-[759px]:[--tabbar-h:calc(64px_+_env(safe-area-inset-bottom))]" : "max-[759px]:[--tabbar-h:0px]"}`}>
      <SectionColors menu={items.map((i) => i.key)} appearance={appearance} />
      {isLaunchChecked() || !hiring ? null : (
        <div role="note" data-testid="test-data-banner" className="bg-warning-bg px-4 py-2 text-center text-sm font-semibold text-warning-text min-[760px]:px-6">
          <span className="min-[760px]:hidden">Test data only</span>
          <span className="hidden min-[760px]:inline">Test data only. Do not enter real applicant information until the launch check is done.</span>
        </div>
      )}
      <div className="app-frame-part min-[760px]:flex">
        <Sidebar items={items} jobs={publicHref("/jobs")} />
        <div className="app-frame-part min-w-0 flex-1">
          <TopBar
            items={items}
            search={hiring ? <HeaderSearch /> : null}
            menu={<HeaderMenu userId={staff.userId} name={staff.name} line={can(staff, "user.manage") ? "Portal admin" : staff.email} signOut={signOutAction} jobs={hiring ? publicHref("/jobs") : null} appearance={appearance} />}
          />
          <SessionKeepAlive />
          <main className="mx-auto max-w-[1160px] has-[[data-practice]]:max-w-none px-4 py-6 max-[759px]:pb-[calc(var(--tabbar-h)+1.5rem)] min-[760px]:px-8 min-[760px]:py-8">{children}</main>
        </div>
      </div>
      {tabbed ? <TabBar items={items} userId={staff.userId} /> : null}
      {/* Story 21.12: photos that waited for a connection go out from any page. */}
      {modules.some((m) => m.key === "receipts") ? <UploadSender userId={staff.userId} /> : null}
      {/* Story 19.8: one read of the numbers for both menus. */}
      <MenuCountsReader drawn={{}} />
      <PageMotion />
      <PageChangeStatus />
      <PageStartsAtTop />
      <HeldPages userId={staff.userId} />
      <CodeAhead />
      <FileOpener />
    </div>
  );
}
