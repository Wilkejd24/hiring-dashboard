import { signOutAction } from "@/src/identity/actions";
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
        <p className="eyebrow">Hiring dashboard</p>
        <div className="flex items-center gap-4">
          <span className="text-sm">
            {staff.name} · <span className="font-mono text-xs uppercase tracking-widest">{appRoleLabel(staff.appRole)}</span>
          </span>
          <form action={signOutAction}>
            <button type="submit" className="rounded-md border border-charcoal px-3 py-1.5 text-sm font-semibold">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <SessionKeepAlive />
      <main className="mx-auto max-w-4xl px-6 py-10">{children}</main>
    </>
  );
}
