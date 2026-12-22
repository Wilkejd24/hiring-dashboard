/**
 * Labels for past background-check entries. Until 2026-12-22 a works-with-minors
 * role had a checklist on each profile that blocked Hired (E06-REQ-24..27). The
 * hiring manager moved the background check to onboarding, so nothing sets these
 * states any more; history still names them, so the labels stay.
 */
const ITEMS: Record<string, { label: string; states: Record<string, string> }> = {
  background_check: {
    label: "Background check",
    states: { not_started: "Not started", submitted: "Submitted", cleared: "Cleared", not_cleared: "Not cleared" },
  },
};

export function safeguardItemLabel(item: string): string | null {
  return ITEMS[item]?.label ?? null;
}

export function safeguardStateLabel(item: string, state: string): string | null {
  return ITEMS[item]?.states[state] ?? null;
}
