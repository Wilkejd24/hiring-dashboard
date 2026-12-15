/**
 * E07-REQ-107: the refusal when a stage still holds open applications. Archived
 * candidates still block the removal (they can be unarchived into the stage), so
 * the message names how many of them are archived. Pure: the server and the
 * stage editor both build the text here.
 */
export function stageInUseMessage(stageName: string, count: number, archived: number): string {
  const are = count === 1 ? "1 candidate is" : `${count} candidates are`;
  const head = `Can't remove "${stageName}": ${are} in it`;
  if (archived <= 0) return `${head}. Move them first.`;
  const of = archived === 1 ? "1 of them archived" : archived === count ? `all ${archived} of them archived` : `${archived} of them archived`;
  const move = archived === 1 ? "unarchive and move the archived one" : "unarchive and move the archived ones";
  return `${head}, ${of}. Move them, or ${move}, first.`;
}
