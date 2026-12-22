/**
 * The automatic emails to candidates, as editable templates. Pure and client-safe (the editor uses it for the live
 * preview and the checks). Each email has a key, a default subject and body (the text the app has always sent) and the
 * `{fields}` that make sense for it. A saved override replaces the default; no override means the default, so an
 * untouched email comes out exactly as before.
 *
 * Fields are written `{first_name}` (lowercase, underscores). Some fields are whole optional lines (`{who_line}`,
 * `{note_section}`): empty when there is nothing to say, and then a line holding only such fields (or a label such as
 * "Who: {interviewers}") is left out, with the blank line around it, so a default never shows an empty label.
 */

export const CHURCH_NAME = "Christ Community Church";

export const AUTO_EMAIL_SUBJECT_MAX = 200;
export const AUTO_EMAIL_BODY_MAX = 10_000;

export const AUTO_EMAIL_KEYS = [
  "application_acknowledgment",
  "application_link",
  "step_sent",
  "interview_offer",
  "interview_pick_again",
  "interview_offer_withdrawn",
  "interview_booked",
  "interview_moved",
  "interview_changed",
  "interview_cancelled",
] as const;
export type AutoEmailKey = (typeof AUTO_EMAIL_KEYS)[number];

export const isAutoEmailKey = (value: unknown): value is AutoEmailKey => typeof value === "string" && (AUTO_EMAIL_KEYS as readonly string[]).includes(value);

export const AUTO_FIELD_NAMES = [
  "first_name",
  "role",
  "church_name",
  "applicant_link",
  "step_title",
  "interview_date",
  "interview_time",
  "interview_length",
  "interview_type",
  "interview_line",
  "location",
  "phone",
  "video_link",
  "meet_link",
  "address",
  "interviewers",
  "who_line",
  "scheduler_first_name",
  "note",
  "note_section",
  "calendar_line",
  "page_line",
  "previous_date",
  "previous_time",
  "previous_length",
  "offer_times",
  "todo_line",
  "reply_line",
] as const;
export type AutoField = (typeof AUTO_FIELD_NAMES)[number];
export type AutoValues = Partial<Record<AutoField, string>>;

export const AUTO_FIELD_INFO: Readonly<Record<AutoField, { meaning: string; sample: string }>> = {
  first_name: { meaning: "The candidate's first name", sample: "Jordan" },
  role: { meaning: "The role's title", sample: "Youth Pastor" },
  church_name: { meaning: "The church's name", sample: CHURCH_NAME },
  applicant_link: { meaning: "The candidate's personal page link", sample: "https://example.org/my/open/abc123" },
  step_title: { meaning: "The title of the step being sent", sample: "Tell us about yourself" },
  interview_date: { meaning: "The interview's day, e.g. Tuesday, March 9, 2027", sample: "Tuesday, March 9, 2027" },
  interview_time: { meaning: "The interview's start time in Central Time", sample: "2:00 PM CST" },
  interview_length: { meaning: "The length in minutes (a number)", sample: "30" },
  interview_type: { meaning: "Phone, Video or In person", sample: "In person" },
  interview_line: { meaning: 'A line such as "Interview: Phone, 30 minutes" (empty with no type)', sample: "Interview: In person, 30 minutes" },
  location: { meaning: "Where it is, worded for the type: call-in line, video link, address or Meet", sample: "123 Main Street, Springfield" },
  phone: { meaning: "The phone number we'll call (Phone interviews)", sample: "(555) 010-1234" },
  video_link: { meaning: "The video call link (Video interviews)", sample: "https://meet.example.org/abc" },
  meet_link: { meaning: "The Google Meet link, when there is one", sample: "https://meet.google.com/abc-defg-hij" },
  address: { meaning: "The address (In person interviews)", sample: "123 Main Street, Springfield" },
  interviewers: { meaning: "The interviewers' names, separated by commas", sample: "Pat Lee, Sam Rivera" },
  who_line: { meaning: 'A line such as "Who: Pat Lee, Sam Rivera" (empty with no interviewers)', sample: "Who: Pat Lee, Sam Rivera" },
  scheduler_first_name: { meaning: "The first name of whoever scheduled it", sample: "Alex" },
  note: { meaning: "The note written for the candidate (empty when none)", sample: "Please bring a photo ID." },
  note_section: { meaning: 'The note with its heading, e.g. "A note from Alex:" (empty when none)', sample: "A note from Alex:\nPlease bring a photo ID." },
  calendar_line: { meaning: "The sentence about the calendar invite", sample: "A calendar invite is attached. Open it to add the interview to your calendar." },
  page_line: { meaning: 'A line such as "Your page: <link>" (empty when the app has no address)', sample: "Your page: https://example.org/my" },
  previous_date: { meaning: "The day it was before it moved", sample: "Monday, March 8, 2027" },
  previous_time: { meaning: "The time it was before it moved", sample: "10:00 AM CST" },
  previous_length: { meaning: "The length before it moved, in minutes", sample: "45" },
  offer_times: { meaning: "The times offered, or how to see the open times", sample: "The times we can offer (Central Time):\n- Tuesday, March 9, 2027 at 2:00 PM CST\n- Wednesday, March 10, 2027 at 9:30 AM CST" },
  todo_line: { meaning: "A sentence when there is something to do on the page (empty otherwise)", sample: "There is something for you to do on your application page." },
  reply_line: { meaning: '"Questions? Reply to this email." when replies reach the church (empty otherwise)', sample: "Questions? Reply to this email." },
};

const LOCATION_FIELDS: AutoField[] = ["location", "phone", "video_link", "address", "meet_link"];

const INTERVIEW_COMMON: AutoField[] = [
  "first_name", "role", "church_name", "interview_date", "interview_time", "interview_length", "interview_type", "interview_line",
  "location", "phone", "video_link", "meet_link", "address", "interviewers", "who_line", "scheduler_first_name", "note", "note_section",
  "calendar_line", "applicant_link", "page_line",
];

export type AutoEmailDef = {
  label: string;
  /** When the email goes out, in words for staff. */
  when: string;
  fields: AutoField[];
  subject: string;
  body: string;
  /** The candidate needs `{applicant_link}` to use the email: saving without it is refused. */
  needsLink?: boolean;
  /** The email names where an interview is: a template with no location field gets a warning. */
  hasLocation?: boolean;
};

export const AUTO_EMAILS: Readonly<Record<AutoEmailKey, AutoEmailDef>> = {
  application_acknowledgment: {
    label: "Application received",
    when: "Right after someone applies through the public form.",
    fields: ["role", "church_name", "applicant_link", "todo_line", "reply_line"],
    needsLink: true,
    subject: "We received your application for {role}",
    body: [
      "Thank you for applying for {role} at {church_name}.",
      "",
      "We have your application and will be in touch.",
      "",
      "{todo_line}",
      "",
      "Your application page (personal; please don't forward it):",
      "{applicant_link}",
      "",
      "{reply_line}",
    ].join("\n"),
  },
  application_link: {
    label: "Your application link",
    when: "When a candidate asks for their link again, or applies again after a decision.",
    fields: ["role", "church_name", "applicant_link"],
    needsLink: true,
    subject: "Your application link",
    body: ["Here is your personal link for your application for {role}:", "", "{applicant_link}", "", "This link is personal. Don't forward it.", "", "{church_name}"].join("\n"),
  },
  step_sent: {
    label: "A next step",
    when: "When staff send a candidate a step (a questionnaire or other task).",
    fields: ["role", "step_title", "church_name", "applicant_link"],
    needsLink: true,
    subject: "A next step for your application",
    body: [
      "There is a next step in your application for {role}: {step_title}.",
      "",
      "Open your personal page to complete it:",
      "",
      "{applicant_link}",
      "",
      "This link is personal. Don't forward it.",
      "",
      "{church_name}",
    ].join("\n"),
  },
  interview_offer: {
    label: "Pick a time for your interview",
    when: "When staff offer a candidate times to choose from.",
    fields: ["first_name", "role", "church_name", "interview_length", "interview_type", "interview_line", "location", "phone", "video_link", "address", "scheduler_first_name", "note", "note_section", "offer_times", "applicant_link"],
    needsLink: true,
    hasLocation: true,
    subject: "Pick a time for your interview",
    body: [
      "Hello {first_name},",
      "",
      "We'd like to set up your interview for {role} ({interview_length} minutes). Please pick a time that works for you.",
      "",
      "{offer_times}",
      "",
      "{interview_line}",
      "",
      "Where: {location}",
      "",
      "{note_section}",
      "",
      "Pick your time here:",
      "",
      "{applicant_link}",
      "",
      "This link is personal. Don't forward it.",
      "",
      "If none of the times work, say so on that page and we'll send new ones.",
      "",
      "{church_name}",
    ].join("\n"),
  },
  interview_pick_again: {
    label: "Please pick another time",
    when: "When neither of the candidate's two times works for the interviewers.",
    fields: ["first_name", "role", "church_name", "applicant_link"],
    needsLink: true,
    subject: "Please pick another interview time",
    body: [
      "Hello {first_name},",
      "",
      "We're sorry, the times you picked for your {role} interview won't work after all. Please pick again from the times now open:",
      "",
      "{applicant_link}",
      "",
      "This link is personal. Don't forward it.",
      "",
      "{church_name}",
    ].join("\n"),
  },
  interview_offer_withdrawn: {
    label: "Interview times withdrawn",
    when: "When staff take back the times they offered.",
    fields: ["first_name", "role", "church_name", "note", "note_section"],
    subject: "Your interview times are withdrawn",
    body: ["Hello {first_name},", "", "We've withdrawn the interview times we offered for {role}. You don't need to do anything.", "", "{note_section}", "", "Reply to this email if you have a question.", "", "{church_name}"].join("\n"),
  },
  interview_booked: {
    label: "Interview scheduled",
    when: "When an interview is booked (Phone, Video, In person or Meet), including when staff confirm a time the candidate asked for.",
    fields: INTERVIEW_COMMON,
    hasLocation: true,
    subject: "Your interview is booked",
    body: [
      "Hello {first_name},",
      "",
      "Your interview for {role} is booked.",
      "",
      "{interview_line}",
      "When: {interview_date} at {interview_time} ({interview_length} minutes)",
      "Where: {location}",
      "{who_line}",
      "",
      "{note_section}",
      "",
      "{calendar_line}",
      "",
      "{page_line}",
      "",
      "Reply to this email if you have a question or can't make it.",
      "",
      "{church_name}",
    ].join("\n"),
  },
  interview_moved: {
    label: "Interview moved",
    when: "When the start time or length of a booked interview changes.",
    fields: [...INTERVIEW_COMMON, "previous_date", "previous_time", "previous_length"],
    hasLocation: true,
    subject: "Your interview has moved",
    body: [
      "Hello {first_name},",
      "",
      "Your interview for {role} has moved.",
      "",
      "Was: {previous_date} at {previous_time} ({previous_length} minutes)",
      "Now: {interview_date} at {interview_time} ({interview_length} minutes)",
      "Where: {location}",
      "{who_line}",
      "",
      "{note_section}",
      "",
      "{calendar_line}",
      "",
      "{page_line}",
      "",
      "Reply to this email if you have a question or can't make it.",
      "",
      "{church_name}",
    ].join("\n"),
  },
  interview_changed: {
    label: "Interview details changed",
    when: "When the place, the interviewers or the note change but not the time.",
    fields: INTERVIEW_COMMON,
    hasLocation: true,
    subject: "Your interview details changed",
    body: [
      "Hello {first_name},",
      "",
      "The details of your interview for {role} changed.",
      "",
      "When: {interview_date} at {interview_time} ({interview_length} minutes)",
      "Where: {location}",
      "{who_line}",
      "",
      "{note_section}",
      "",
      "{calendar_line}",
      "",
      "{page_line}",
      "",
      "Reply to this email if you have a question or can't make it.",
      "",
      "{church_name}",
    ].join("\n"),
  },
  interview_cancelled: {
    label: "Interview cancelled",
    when: "When a booked interview is cancelled.",
    fields: ["first_name", "role", "church_name", "interview_date", "interview_time", "scheduler_first_name", "note", "note_section", "applicant_link", "page_line"],
    subject: "Your interview on {interview_date} is cancelled",
    body: [
      "Hello {first_name},",
      "",
      "Your interview for {role} on {interview_date} at {interview_time} is cancelled.",
      "",
      "{note_section}",
      "",
      "{page_line}",
      "",
      "Reply to this email if you have a question.",
      "",
      "{church_name}",
    ].join("\n"),
  },
};

export const defaultTemplate = (key: AutoEmailKey): { subject: string; body: string } => ({ subject: AUTO_EMAILS[key].subject, body: AUTO_EMAILS[key].body });

/** Sample values for the editor's preview: every field of that email, filled in. */
export function sampleValues(key: AutoEmailKey): AutoValues {
  return Object.fromEntries(AUTO_EMAILS[key].fields.map((f) => [f, AUTO_FIELD_INFO[f].sample])) as AutoValues;
}

// ---------------------------------------------------------------------------
// Rendering

const FIELD_TOKEN = /\{([a-z_]+)\}/g;

function valueOf(values: AutoValues, name: string): string {
  return Object.hasOwn(values, name) ? ((values as Record<string, string | undefined>)[name] ?? "") : "";
}

/**
 * Fills the fields in one pass: a missing or unknown field is blank, and a value is never read for fields itself
 * (a note holding "{role}" stays as typed). When a line holds only empty fields, or is a label ending in a colon
 * whose fields are all empty, the line is left out and the blank lines left next to each other become one.
 */
export function renderAutoText(text: string, values: AutoValues): string {
  let dropped = false;
  const out: string[] = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const names = [...line.matchAll(FIELD_TOKEN)].map((m) => m[1]);
    if (names.length === 0) {
      out.push(line);
      continue;
    }
    const rest = line.replace(FIELD_TOKEN, "").trim();
    if (names.every((n) => valueOf(values, n) === "") && (rest === "" || rest.endsWith(":"))) {
      dropped = true;
      continue;
    }
    out.push(line.replace(FIELD_TOKEN, (_, n: string) => valueOf(values, n)));
  }
  let result = out.join("\n");
  if (dropped) result = result.replace(/\n{3,}/g, "\n\n");
  return result.replace(/\n+$/, "");
}

/** A subject on one line (any run of whitespace is one space), at most 200 characters (cut with "…"). */
export function renderAutoSubject(text: string, values: AutoValues): string {
  const subject = renderAutoText(text, values).replace(/\s+/g, " ").trim();
  const chars = [...subject];
  return chars.length <= AUTO_EMAIL_SUBJECT_MAX ? subject : `${chars.slice(0, AUTO_EMAIL_SUBJECT_MAX - 1).join("").trimEnd()}…`;
}

/** The email for `key`: the saved override or, with none, the default, filled with `values`. */
export function renderAutoEmail(key: AutoEmailKey, template: { subject: string; body: string } | null | undefined, values: AutoValues): { subject: string; body: string } {
  const t = template ?? defaultTemplate(key);
  const d = defaultTemplate(key);
  // Wording that fills in to nothing (every field blank) falls back to the default, so a message is never empty.
  return { subject: renderAutoSubject(t.subject, values) || renderAutoSubject(d.subject, values), body: renderAutoText(t.body, values) || renderAutoText(d.body, values) };
}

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
