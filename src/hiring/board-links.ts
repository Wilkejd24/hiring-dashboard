/** Story 13.4: the links the kit builds. Pure, so the boards page can use them in the browser. */

/** E13-REQ-32: the apply link a board's post uses; story 1 records `?source=<key>` as the application's source (lower case, a-z 0-9 - _, max 40). */
export function applyLink(origin: string, roleId: string, boardKey: string): string {
  return `${origin.replace(/\/+$/, "")}/jobs/${roleId}?source=${encodeURIComponent(boardKey)}`;
}

/** E13-REQ-33: Google's Rich Results test for a job address. */
export function richResultsUrl(jobUrl: string): string {
  return `https://search.google.com/test/rich-results?url=${encodeURIComponent(jobUrl)}`;
}

/** The public job feed Indeed can read (./job-feed.ts). */
export const FEED_PATH = "/jobs/feed.xml";
