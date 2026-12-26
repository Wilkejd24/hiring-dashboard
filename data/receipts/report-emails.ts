import { isValidEmail, normalizeEmail } from "../core/email-format";

/** "Send reports to" (story 21.11), typed as in the old app: separated by commas, semicolons, spaces or new lines. */

export const REPORT_EMAILS_MAX = 5;

export function parseReportEmails(input: string): { list: string[] } | { problem: string } {
  const list = [...new Set(input.split(/[\s,;]+/).map(normalizeEmail).filter(Boolean))];
  const bad = list.find((x) => !isValidEmail(x));
  if (bad) return { problem: `“${bad}” doesn’t look like an email address.` };
  return list.length > REPORT_EMAILS_MAX ? { problem: `Up to ${REPORT_EMAILS_MAX} addresses.` } : { list };
}

/** "a@example.org and b@example.org". */
export const emailsWords = (list: string[]) => (list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);

export type ReportEmails = {
  /** The person's own choice. Null follows the church's. */
  own: string[] | null;
  church: string[] | null;
};

/** Where a person's reports are emailed (story 21.11): their own addresses, or else the church's as it is now. */
export const sendsTo = (e: ReportEmails): string[] => e.own ?? e.church ?? [];
