import * as z from "zod";
import { normalizePhone, PHONE_ERROR } from "@/data/core/phone-format";
import { scorecardItemsSchema } from "./scorecard-model";
import { INTERVIEW_LENGTHS, type InterviewTypeId } from "./interview-types";

/** Epic 16 story 6: what an interview template holds, and its input check. Pure. */

export const TEMPLATE_NAME_MAX = 60;
const PLACE_MAX = 500;
const NOTE_MAX = 1000;
const INTERVIEWERS_MAX = 20;

export type InterviewTemplate = {
  id: string;
  name: string;
  typeId: InterviewTypeId;
  lengthMinutes: number;
  place: string | null;
  interviewerNote: string | null;
  /** Story 16.5: things to rate; empty uses the role's list. */
  scorecardItems: string[];
  /** Active staff only. */
  interviewerIds: string[];
};

export const PLACE_LABEL: Record<InterviewTypeId, string> = {
  phone: "Phone number we'll call (optional)",
  video: "Video link (optional)",
  in_person: "Address or room (optional)",
};

export const PLACE_HINT: Record<InterviewTypeId, string> = {
  phone: "Left empty, the candidate's own number is used.",
  video: "Left empty, a Google Meet link is made when the calendar is connected.",
  in_person: "Left empty, the church address is used.",
};

export const DUPLICATE_TEMPLATE_NAME = "Another template already has that name.";

export const interviewTemplateSchema = z
  .object({
    name: z.string({ error: "Name the template." }).trim().min(1, { error: "Name the template." }).max(TEMPLATE_NAME_MAX, { error: `Use ${TEMPLATE_NAME_MAX} characters or fewer.` }),
    typeId: z.enum(["phone", "video", "in_person"], { error: "Choose Phone, Video or In person." }),
    lengthMinutes: z.coerce.number().refine((n) => (INTERVIEW_LENGTHS as readonly number[]).includes(n), { error: "Choose 30, 60 or 90 minutes." }),
    place: z.string().trim().max(PLACE_MAX, { error: `Use ${PLACE_MAX} characters or fewer.` }).default(""),
    interviewerNote: z.string().trim().max(NOTE_MAX, { error: "Use 1,000 characters or fewer." }).default(""),
    scorecardItems: z.preprocess((v) => v ?? "", scorecardItemsSchema),
    interviewerIds: z.array(z.uuid({ error: "Choose interviewers from the list." })).max(INTERVIEWERS_MAX, { error: `Choose ${INTERVIEWERS_MAX} interviewers or fewer.` }),
  })
  .transform((t, ctx) => {
    let place = t.place || null;
    if (place && t.typeId === "video" && !/^https:\/\/\S+$/i.test(place)) ctx.addIssue({ code: "custom", path: ["place"], message: "The video link must start with https://." });
    if (place && t.typeId === "phone") {
      place = normalizePhone(place);
      if (!place) ctx.addIssue({ code: "custom", path: ["place"], message: PHONE_ERROR });
    }
    return { ...t, place, interviewerNote: t.interviewerNote || null, interviewerIds: [...new Set(t.interviewerIds)] };
  });

export type InterviewTemplateInput = z.output<typeof interviewTemplateSchema>;
