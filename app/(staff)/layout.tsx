import { signOutAction } from "@/src/identity/actions";
import Link from "next/link";
import { can } from "@/src/identity/permissions";
import { appRoleLabel, isLaunchChecked, requireStaffSession } from "@/src/identity/session";
import { SessionKeepAlive } from "./session-keep-alive";

export const dynamic = "force-dynamic";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaffSession();

  return (
    <>
      {isLaunchChecked() ? null : (
        <div role="note" data-testid="test-data-banner" className="bg-wheat px-6 py-2 text-center text-sm font-semibold text-charcoal">
          Test data only. Do not enter real applicant information until the launch check is done.
        </div>
      )}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-alabaster bg-white px-6 py-4">
        <div className="flex flex-wrap items-center gap-6">
          <p className="eyebrow">Hiring dashboard</p>
          <nav aria-label="Main">
            <ul className="flex flex-wrap items-center gap-4 text-sm font-semibold">
              <li>
                <Link href="/" className="underline-offset-4 hover:underline">
                  Roles
                </Link>
              </li>
              {can(staff.appRole, "user.manage") ? (
                <li>
                  <Link href="/users" className="underline-offset-4 hover:underline">
                    Users
                  </Link>
                </li>
              ) : null}
              {can(staff.appRole, "access_log.read") ? (
                <li>
                  <Link href="/access-log" className="underline-offset-4 hover:underline">
                    Access log
                  </Link>
                </li>
              ) : null}
            </ul>
          </nav>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm">
            {staff.name} ·{" "}
            <span data-testid="app-role" className="font-mono text-xs uppercase tracking-widest">
              {appRoleLabel(staff.appRole)}
            </span>
          </span>
          <form action={signOutAction}>
            <button type="submit" className="rounded-md border border-charcoal px-3 py-1.5 text-sm font-semibold">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <SessionKeepAlive />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
    </>
  );
}
