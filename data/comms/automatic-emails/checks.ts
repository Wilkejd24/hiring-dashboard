// What stops an edited automatic email from being saved, and what only warns (browser and server).

import type { AutoField } from "./fields";
import { type AutoEmailKey, AUTO_EMAILS } from "./wording";

export const AUTO_EMAIL_SUBJECT_MAX = 200;
export const AUTO_EMAIL_BODY_MAX = 10_000;

const LOCATION_FIELDS: AutoField[] = ["location", "phone", "video_link", "address", "meet_link"];

// ---------------------------------------------------------------------------
// Checks on save

export function unknownAutoFields(text: string, key: AutoEmailKey): string[] {
  const allowed = new Set<string>(AUTO_EMAILS[key].fields.map((f) => `{${f}}`));
  const found = text.match(/\{[^{}\n]{1,40}\}/g) ?? [];
  return [...new Set(found)].filter((t) => !allowed.has(t));
}

export function unknownAutoFieldMessage(tokens: string[]): string {
  return tokens.length === 1 ? `${tokens[0]} isn't a field for this email. Use only the fields listed.` : `${tokens.join(", ")} aren't fields for this email. Use only the fields listed.`;
}

export const AUTO_LINK_MISSING = "This email must include {applicant_link}, or the candidate has no way to open their page.";
export const AUTO_LOCATION_WARNING =
  "This email has no location field ({location}, {phone}, {video_link}, {address} or {meet_link}). Candidates for Phone, Video and In person interviews won't be told where it is.";

export type AutoChecks = { errors: { subject?: string; body?: string }; warnings: string[] };

/** The errors that block a save and the warnings that don't. */
export function checkAutoEmail(key: AutoEmailKey, input: { subject: string; body: string }): AutoChecks {
  const def = AUTO_EMAILS[key];
  const errors: AutoChecks["errors"] = {};
  const warnings: string[] = [];
  const subject = input.subject.trim();
  const body = input.body.trim();
  if (subject === "") errors.subject = "Enter a subject.";
  else if (/[\r\n]/.test(subject)) errors.subject = "Keep the subject on one line.";
  else if ([...subject].length > AUTO_EMAIL_SUBJECT_MAX) errors.subject = "Keep the subject to 200 characters or fewer.";
  else {
    const unknown = unknownAutoFields(subject, key);
    if (unknown.length > 0) errors.subject = unknownAutoFieldMessage(unknown);
  }
  if (body === "") errors.body = "Write the message.";
  else if ([...body].length > AUTO_EMAIL_BODY_MAX) errors.body = "Keep the message to 10,000 characters or fewer.";
  else {
    const unknown = unknownAutoFields(body, key);
    if (unknown.length > 0) errors.body = unknownAutoFieldMessage(unknown);
    else if (def.needsLink && !body.includes("{applicant_link}")) errors.body = AUTO_LINK_MISSING;
  }
  if (def.hasLocation && !errors.body && !LOCATION_FIELDS.some((f) => body.includes(`{${f}}`))) warnings.push(AUTO_LOCATION_WARNING);
  return { errors, warnings };
}
