/** E03-REQ-35 (OKR-3): the role page's line for candidates link holders opened. */
export function openedThroughLinkText(count: number): string {
  return `Opened through a link: ${count}`;
}

/**
 * OKR-3, shown next to the opened count at all times (hiring manager, 2026-12-15). The hiring
 * manager enters the count when the role is Filled or Closed, so an open role has none yet.
 */
export function emailedAttachmentsText(count: number | null): string {
  return count === null ? "Emailed attachments: entered when the role is Filled or Closed" : `Emailed attachments: ${count}`;
}
