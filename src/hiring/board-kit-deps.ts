/**
 * Story 13.4: the three things the Post to job boards kit reads from stories 1
 * and 3 of Epic 13 (source labels, pay, apply-by date). They are gathered here
 * so those stories can land first or after this one: when they are on main,
 * the bodies below point at `sources.ts`, `formatPay` and the role's apply-by
 * column, and nothing else in the kit changes.
 */

/** The label story 1's `sourceLabel(key)` gives a board's source; applications store this text in `application.source`. */
export function boardSourceLabel(key: string, boardName: string): string {
  return key === "other" ? boardName : boardName;
}

/** Story 3's `formatPay` for the role, or null when no pay is set. */
export function rolePayText(_role: Record<string, unknown>): string | null {
  return null;
}

/** Story 3's apply-by date (`YYYY-MM-DD`, church time), or null when none is set. */
export function roleApplyBy(_role: Record<string, unknown>): string | null {
  return null;
}

/**
 * E13-REQ-31, 35: whether the role is listed on a church date. Story 3 gives
 * `isListed` an apply-by date; until it is on main this adds the date test.
 */
export function listedOn(role: { status: string; takesApplications: boolean; applyBy?: string | null }, today: string): boolean {
  return role.status === "open" && role.takesApplications && !(role.applyBy && role.applyBy < today);
}
