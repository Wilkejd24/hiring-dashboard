// What the Send message dialog sends in, and how long a message is held before it goes.

import * as z from "zod";
import { HiringInputError } from "@/data/hiring/errors";
import {
  BODY_MAX_LENGTH,
  MESSAGE_HOLD_MS,
  sendableMessageKinds,
  SUBJECT_MAX_LENGTH,
} from "../model";
import { MAX_ATTACHMENTS, TOO_MANY_ATTACHMENTS, attachmentSources } from "../attachment-limits";
import { sendLaterInstant, type SendLaterTime } from "../send-later";
import { SUBJECT_TOO_LONG, SUBJECT_ONE_LINE, BODY_TOO_LONG } from "./refusals";

export const messageIdSchema = z.uuid();
export const templateIdSchema = z.uuid();

/**
 * E05-REQ-03, 05, 15: what the person sends, as edited. Trimmed at the ends
 * only, so the body's line breaks are kept; the subject is one line.
 * `messageId` is made by the dialog when it opens, so a second Send of the
 * same dialog (another tab, a reload, a double click) records nothing new.
 */
export const messageSchema = z.object({
  messageId: z.uuid({ error: "Reload the page and try again." }),
  templateId: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.uuid({ error: "Choose a template." }).nullable()),
  kind: z.enum(sendableMessageKinds, { error: "Choose update or decision." }),
  subject: z
    .string({ error: "Enter a subject." })
    .trim()
    .min(1, { error: "Enter a subject." })
    .max(SUBJECT_MAX_LENGTH, { error: SUBJECT_TOO_LONG })
    .refine((v) => !/[\r\n]/.test(v), { error: SUBJECT_ONE_LINE }),
  body: z
    .string({ error: "Write the message." })
    .trim()
    .min(1, { error: "Write the message." })
    .max(BODY_MAX_LENGTH, { error: BODY_TOO_LONG }),
  /** Epic 16, story 9: files to send with it, from this application's documents or the company files. */
  attachments: z
    .array(z.object({ source: z.enum(attachmentSources), id: z.uuid() }), { error: "Reload the page and try again." })
    .max(MAX_ATTACHMENTS, { error: TOO_MANY_ATTACHMENTS })
    .optional(),
  /** Epic 16, story 9: a day and time in church time; absent sends it after the 5-minute undo window. */
  sendLater: z.object({ date: z.string(), time: z.string() }, { error: "Choose a day and time." }).nullish(),
  /** "Send a message after all": the sender saw that nothing was to be sent, and sends a decision message anyway. */
  afterAll: z.boolean().optional(),
});
export type MessageInput = z.infer<typeof messageSchema>;

/**
 * E09-REQ-11: the undo window. 5 minutes; a development or test run may shorten it with MESSAGE_HOLD_SECONDS
 * (0 sends at once, as before story 9.4). A production build ignores the variable, so the hold cannot be turned off there.
 */
export function messageHoldMs(env: Record<string, string | undefined> = process.env): number {
  if (env.NODE_ENV === "production") return MESSAGE_HOLD_MS;
  const raw = env.MESSAGE_HOLD_SECONDS;
  if (raw === undefined || raw.trim() === "") return MESSAGE_HOLD_MS;
  const seconds = Number(raw);
  return Number.isInteger(seconds) && seconds >= 0 && seconds <= 3600 ? seconds * 1000 : MESSAGE_HOLD_MS;
}

export function sendLaterTime(input: SendLaterTime, now: Date): Date {
  const result = sendLaterInstant(input, now);
  if (!result.ok) throw new HiringInputError("invalid_input", result.message, { sendLater: result.message });
  return result.at;
}
