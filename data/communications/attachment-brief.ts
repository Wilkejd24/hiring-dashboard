import type { Spot } from "./attachment-kinds";

/** Story 22.13: attachments in the words of the design brief, one a line: the name or the link, and what was said of it. */

export type BriefAttachment = { spot: Spot; name: string; link: string | null; note: string };

const line = (a: BriefAttachment) => [a.link ?? a.name, a.note].filter(Boolean).join(": ");
const MORE = "More are on the request.";

/** `before` and as many lines as fit under `max`; the request and Download all still have the rest. */
function fitted(before: string, lines: string[], max: number): string {
  let text = before;
  for (const [i, next] of lines.entries()) {
    const added = text ? `${text}\n${next}` : next;
    const room = i === lines.length - 1 ? max : max - MORE.length - 1;
    if (added.length > room) return text ? `${text}\n${MORE}`.slice(0, max) : MORE;
    text = added;
  }
  return text;
}

/** "Designs you like": an old link answer first, then the inspiration. */
export const inspirationWords = (oldAnswer: string, attachments: readonly BriefAttachment[], max: number) =>
  fitted(oldAnswer, attachments.filter((a) => a.spot === "inspiration").map(line), max);

/** The description, with the additional attachments after an empty line. */
export function descriptionWords(description: string, attachments: readonly BriefAttachment[], max: number): string {
  const lines = attachments.filter((a) => a.spot === "extra").map(line);
  if (lines.length === 0) return description;
  const head = description ? `${description}\n\nFiles to use:` : "Files to use:";
  // No room left even for the first line: leave the description as it is.
  return head.length + MORE.length + 1 > max ? description : fitted(head, lines, max);
}
