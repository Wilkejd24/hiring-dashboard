"use client";

/**
 * Story 20.3: giving a Staff person a task shows them a little of the hire, limited role or not, so the one giving it
 * is told what. A template has no hire yet. Nothing when the person chosen is not Staff.
 */
export function StaffNote({ name, hire }: { name: string | undefined; hire?: string }) {
  return name ? (
    <p className="mt-1 text-sm text-text-muted" data-testid="staff-owner-note">
      {name} will see {hire ? `${hire}’s` : "each new hire’s"} name, role and start date.
    </p>
  ) : null;
}
