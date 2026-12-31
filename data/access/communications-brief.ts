import { eq } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import { isDay } from "@/data/communications/days";
import { BRIEF_TEXT_MAX, FILE_TYPES, SIZES, touchedBy, type BriefValues } from "@/data/communications/design";
import { communicationJob, communicationRequest } from "@/data/communications/schema";
import { lockForWorkTx, OWN_JOB, readDesignTx, writeTx, type DesignView } from "./communications-design";
import { change, read } from "./communications-requests";
import { invalid } from "./communications";
import type { Actor } from "./index";
import { isId } from "@/data/core/ids";

/** Stories 22.2 and 22.7: the brief's own page, reading it and saving it. Events never hold its words. */

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export type Brief = { requestId: string; what: string; design: DesignView; values: BriefValues; designUrl: string };

/** The brief to change, for whoever works on the design; to anyone else it isn't there. */
export async function getBrief(actor: Actor | null, requestId: string, now: Date = new Date()): Promise<Brief | null> {
  return read<Brief | null>(actor, OWN_JOB, "communication_request.brief_viewed", (r) => (r ? 1 : 0), async (tx, a) => {
    const [row] = isId(requestId) ? await tx.select().from(communicationRequest).where(eq(communicationRequest.id, requestId)) : [];
    if (!row) return null;
    const [job] = (await tx.select().from(communicationJob).where(eq(communicationJob.requestId, row.id))).filter((j) => j.kind === "design");
    const design = job ? await readDesignTx(tx, a, row, job.ownerId, churchDate(now)) : null;
    return design?.work ? { requestId: row.id, what: row.what, design, values: design.work.values, designUrl: design.work.designUrl } : null;
  });
}

const yesNo = (value: unknown) => (value === true || value === false ? value : null);
const chosenFrom = <T extends string>(all: readonly T[], value: unknown) => all.filter((x) => Array.isArray(value) && value.includes(x));

/** A date typed by a person may not be in the past; one already there may stay. */
function cleanBrief(input: BriefValues, before: BriefValues, today: string): BriefValues {
  const values: BriefValues = {
    title: text(input?.title),
    finalized: yesNo(input?.finalized),
    content: text(input?.content),
    firstDraftOn: text(input?.firstDraftOn),
    finalOn: text(input?.finalOn),
    sizes: chosenFrom(SIZES, input?.sizes),
    bleeds: input?.bleeds === true,
    audience: text(input?.audience),
    inspiration: text(input?.inspiration),
    description: text(input?.description),
    fileTypes: chosenFrom(FILE_TYPES, input?.fileTypes),
    stockPhotos: yesNo(input?.stockPhotos),
  };
  const problems: Record<string, string> = {};
  for (const key of ["title", "content", "audience", "inspiration", "description"] as const) {
    if (values[key].length > BRIEF_TEXT_MAX) problems[key] = `Keep this under ${BRIEF_TEXT_MAX} characters.`;
  }
  for (const key of ["firstDraftOn", "finalOn"] as const) {
    if (!isDay(values[key])) problems[key] = "Choose a date.";
    else if (values[key] !== before[key] && values[key] < today) problems[key] = "Choose today or a later day.";
  }
  if (!problems.firstDraftOn && !problems.finalOn && values.finalOn < values.firstDraftOn) problems.finalOn = "The final date is before the first draft.";
  if (Object.keys(problems).length > 0) throw invalid(problems);
  return values;
}

/** Saves the brief as typed. */
export async function saveBrief(actor: Actor | null, jobId: string, input: { version: string; values: BriefValues }, now: Date = new Date()) {
  return change(actor, OWN_JOB, "communication_request.brief_saved", async (tx, a) => {
    const today = churchDate(now);
    const { row, d } = await lockForWorkTx(tx, a, jobId, input?.version, today);
    const values = cleanBrief(input.values, d.now.values, today);
    const sent = d.now.state !== "to_send";
    await writeTx(tx, d, {
      brief: { ...d.stored?.brief, values, touched: touchedBy(d.now.values, values, d.stored?.brief.touched ?? []) },
      ...(sent ? { firstDraftOn: values.firstDraftOn, finalOn: values.finalOn } : {}),
    });
    return row.id;
  });
}
