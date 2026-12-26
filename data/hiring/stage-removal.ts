/**
 * E07-REQ-107: the refusal when a stage that holds open applications is removed
 * without saying where they go. Archived candidates count (they move too), so
 * the message names how many of them are archived.
 */
export function stageInUseMessage(stageName: string, count: number, archived: number): string {
  const are = count === 1 ? "1 candidate is" : `${count} candidates are`;
  const head = `Can't remove "${stageName}": ${are} in it`;
  if (archived <= 0) return `${head}. Move them first.`;
  const of = archived === 1 ? "1 of them archived" : archived === count ? `all ${archived} of them archived` : `${archived} of them archived`;
  const move = archived === 1 ? "unarchive and move the archived one" : "unarchive and move the archived ones";
  return `${head}, ${of}. Move them, or ${move}, first.`;
}

/** The reason on each person's history when a stage they were in is removed. */
export const STAGE_REMOVED_REASON = "Stage removed: ";
export const stageRemovedReason = (stageName: string) => `${STAGE_REMOVED_REASON}${stageName}`;
