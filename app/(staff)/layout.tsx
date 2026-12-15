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
                <Link href="/roles" className="underline-offset-4 hover:underline">
                  Roles
                </Link>
              </li>
              {can(staff.appRole, "message.send") ? (
                <li>
                  <Link href="/templates" className="underline-offset-4 hover:underline">
                    Templates
                  </Link>
                </li>
              ) : null}
              {can(staff.appRole, "record.manage") ? (
                <li>
                  <Link href="/records" className="underline-offset-4 hover:underline">
                    Records
                  </Link>
                </li>
              ) : null}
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
        {/* E02-UX-90: every staff page has the candidate search box; below 760px it takes a full row. */}
        <form
          role="search"
          action="/search"
          method="get"
          className="order-last flex w-full items-center gap-1.5 rounded-md border border-alabaster bg-porcelain px-2.5 py-1.5 min-[760px]:order-none min-[760px]:w-auto min-[760px]:min-w-[280px]"
          data-testid="header-search"
        >
          <span aria-hidden="true" className="text-sm text-[#6d6a66]">
            ⌕
          </span>
          <input
            type="search"
            name="q"
            aria-label="Search candidates"
            placeholder="Search candidates, notes, documents…"
            maxLength={200}
            className="w-full min-w-0 border-0 bg-transparent p-0 text-sm text-charcoal placeholder:text-[#6d6a66]"
          />
        </form>
        <div className="flex items-center gap-4">
          <span className="text-sm">
            {staff.name} ·{" "}
            <span data-testid="app-role" className="text-[13px] font-semibold">
              {appRoleLabel(staff.appRole)}
            </span>
          </span>
          <form action={signOutAction}>
            <button type="submit" className="rounded-md border border-charcoal px-3 py-1.5 text-sm font-semibold hover:bg-alabaster">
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
