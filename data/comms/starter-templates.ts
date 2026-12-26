import type { TemplateKind } from "./model";

/**
 * The five starter templates (E05-REQ-16, D4), with fixed ids. Migration
 * `0012_messages` inserts exactly these rows; `tests/integration/message-starter-templates.test.ts`
 * compares a freshly migrated database with this list, and the test reset
 * re-inserts them. Change both together (story 5.2 edits them in the app).
 */
export type StarterTemplate = { id: string; name: string; kind: TemplateKind; subject: string; body: string };

const SIGNATURE = "{sender name}\nChrist Community Church";

export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  {
    id: "0193c000-0000-7000-8000-000000000001",
    name: "Application update",
    kind: "update",
    subject: "Your application for {role title}",
    body: [
      "Hi {first name},",
      "",
      "Thank you for your interest in the {role title} position at Christ Community Church. We have your application and are still reviewing candidates. We'll be in touch as soon as we have news to share.",
      "",
      "Thank you for your patience.",
      "",
      SIGNATURE,
    ].join("\n"),
  },
  {
    id: "0193c000-0000-7000-8000-000000000002",
    name: "Next step",
    kind: "update",
    subject: "Next step for {role title}",
    body: [
      "Hi {first name},",
      "",
      "Thank you for the time you've given so far to the {role title} process. We'd like to invite you to the next step. I'll follow up with the details, and you can reply to this email with any questions.",
      "",
      "We're grateful for your interest in serving at Christ Community Church.",
      "",
      SIGNATURE,
    ].join("\n"),
  },
  {
    id: "0193c000-0000-7000-8000-000000000003",
    name: "Not moving forward",
    kind: "decision",
    subject: "Your application for {role title}",
    body: [
      "Hi {first name},",
      "",
      "Thank you for applying for the {role title} position and for the time you gave to the process. After careful and prayerful consideration, we have decided not to move forward with your application.",
      "",
      "We're grateful for your interest in Christ Community Church and wish you every blessing in what comes next.",
      "",
      SIGNATURE,
    ].join("\n"),
  },
  {
    id: "0193c000-0000-7000-8000-000000000004",
    name: "Position filled",
    kind: "decision",
    subject: "The {role title} position has been filled",
    body: [
      "Hi {first name},",
      "",
      "Thank you for your interest in the {role title} position. I wanted to let you know personally that the position has now been filled.",
      "",
      "We're grateful you considered serving with us, and we wish you every blessing.",
      "",
      SIGNATURE,
    ].join("\n"),
  },
  {
    id: "0193c000-0000-7000-8000-000000000005",
    name: "Welcome aboard",
    kind: "decision",
    subject: "Welcome to Christ Community Church",
    body: [
      "Hi {first name},",
      "",
      "We're delighted to welcome you as our new {role title}! Thank you for your patience through the process. I'll be in touch soon about next steps and your first days with us.",
      "",
      "We're so glad you're joining us.",
      "",
      SIGNATURE,
    ].join("\n"),
  },
  {
    id: "0193c000-0000-7000-8000-000000000006",
    name: "Welcome",
    kind: "welcome",
    subject: "Welcome to Christ Community Church, {first name}",
    body: [
      "Hi {first name},",
      "",
      "We're so glad you're joining us as our new {role title}, starting {start date}. Here is your private welcome page with when and where to arrive, who to ask for, what to bring and your first-day schedule:",
      "",
      "{welcome link}",
      "",
      "This link is personal. Please don't forward it.",
      "",
      SIGNATURE,
    ].join("\n"),
  },
  {
    id: "0193c000-0000-7000-8000-000000000007",
    name: "Welcome reminder",
    kind: "welcome_reminder",
    subject: "Your welcome page and tasks, {first name}",
    body: [
      "Hi {first name},",
      "",
      "A friendly reminder that you start as our new {role title} on {start date}, and a few of your tasks are still open. Your private welcome page has them all:",
      "",
      "{welcome link}",
      "",
      "This link is personal. Please don't forward it.",
      "",
      SIGNATURE,
    ].join("\n"),
  },
];
