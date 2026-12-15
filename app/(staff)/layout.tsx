import { signOutAction } from "@/src/identity/actions";
import Link from "next/link";
import { can } from "@/src/identity/permissions";
import { appRoleLabel, isLaunchChecked, requireStaffSession } from "@/src/identity/session";
import { HeaderMenu, type HeaderNavItem } from "./header-menu";
import { HeaderSearch } from "./header-search";
import { SessionKeepAlive } from "./session-keep-alive";

export const dynamic = "force-dynamic";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaffSession();

  const items: HeaderNavItem[] = [
    { href: "/roles", label: "Roles" },
    ...(can(staff.appRole, "message.send") ? [{ href: "/templates", label: "Templates" }] : []),
    ...(can(staff.appRole, "record.manage") ? [{ href: "/records", label: "Records" }] : []),
    ...(can(staff.appRole, "user.manage") ? [{ href: "/users", label: "Users" }] : []),
    ...(can(staff.appRole, "access_log.read") ? [{ href: "/access-log", label: "Access log" }] : []),
  ];

  return (
    <>
      {isLaunchChecked() ? null : (
        <div role="note" data-testid="test-data-banner" className="bg-wheat px-4 py-2 text-center text-sm font-semibold text-charcoal min-[760px]:px-6">
          <span className="min-[760px]:hidden">Test data only</span>
          <span className="hidden min-[760px]:inline">Test data only. Do not enter real applicant information until the launch check is done.</span>
        </div>
      )}
      <header className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-alabaster bg-white px-4 py-2 min-[760px]:px-6 min-[760px]:py-4">
        <div className="flex items-center gap-6">
          <Link href="/" className="eyebrow">
            Hiring dashboard
          </Link>
          <nav aria-label="Main" className="hidden min-[760px]:block">
            <ul className="flex flex-wrap items-center gap-4 text-sm font-semibold">
              {items.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="underline-offset-4 hover:underline">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="contents">
          <HeaderSearch />
          <HeaderMenu items={items} name={staff.name} roleLabel={appRoleLabel(staff.appRole)} signOut={signOutAction} />
        </div>
      </header>
      <SessionKeepAlive />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
    </>
  );
}
