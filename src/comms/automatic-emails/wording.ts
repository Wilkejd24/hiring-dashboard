// Each automatic email: when it goes out, which fields it has and the built-in text (browser and server).

import { type AutoField, type AutoValues, AUTO_FIELD_INFO } from "./fields";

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
