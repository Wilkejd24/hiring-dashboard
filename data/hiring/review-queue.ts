/**
 * Story 18.2: the order Review goes through a role's new applicants, oldest first. The place is the person on screen
 * (in the address), not a stored list, so Back and reload show the same person, and Skip, Move and Decline go to the
 * next new applicant after them.
 */
type Row = { id: string; createdAt: Date };

const after = (a: Row, b: Row) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function reviewQueue<T extends Row>(rows: readonly T[], isNew: (row: T) => boolean, at: string | null) {
  const waiting = rows.filter(isNew).sort(after);
  const current = at ? (rows.find((r) => r.id === at) ?? null) : null;
  const rest = current ? waiting.filter((r) => after(r, current) > 0) : waiting;
  return { waiting, current, next: rest[0] ?? null, remaining: rest.length };
}

/** Where a link to Review goes: straight to the first of `newRows` when the page has them, so Review need not redirect. */
export function reviewHref(roleId: string, newRows: readonly Row[]): string {
  const first = reviewQueue(newRows, () => true, null).waiting[0];
  return `/roles/${roleId}/review${first ? `?a=${first.id}&n=1` : ""}`;
}
