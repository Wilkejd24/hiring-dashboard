import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { user } from "@/src/core/schema";
import { CANDIDATE_VIEWERS } from "@/src/identity/permissions";
import type { Tx } from "@/src/platform/db";
import type { InterviewTemplate, InterviewTemplateInput } from "./interview-template-model";
import type { InterviewTypeId } from "./scheduling-settings";
import * as schema from "./schema";

/**
 * Interview templates (Epic 16 story 6). Each operation takes an open
 * transaction and checks no permission: callers reach them through
 * `src/access/interview-templates.ts`. Interviews copy a template's values, so
 * changing or deleting one never touches an interview.
 */

export async function listInterviewTemplatesTx(tx: Tx): Promise<InterviewTemplate[]> {
  const rows = await tx.select().from(schema.interviewTemplate).orderBy(asc(sql`lower(${schema.interviewTemplate.name})`));
  if (rows.length === 0) return [];
  // Someone since deactivated, or without hiring access, is left out rather than offered.
  const people = await tx
    .select({ templateId: schema.interviewTemplateInterviewer.templateId, userId: schema.interviewTemplateInterviewer.userId })
    .from(schema.interviewTemplateInterviewer)
    .innerJoin(user, and(eq(user.id, schema.interviewTemplateInterviewer.userId), eq(user.active, true), inArray(user.appRole, CANDIDATE_VIEWERS)))
    .orderBy(asc(user.name), asc(user.id));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    typeId: r.typeId as InterviewTypeId,
    lengthMinutes: r.lengthMinutes,
    place: r.place,
    interviewerNote: r.interviewerNote,
    scorecardItems: r.scorecardItems,
    interviewerIds: people.filter((p) => p.templateId === r.id).map((p) => p.userId),
  }));
}

/** Creates (`id` null) or replaces a template. Null when the id is unknown; "interviewers" when one isn't active staff. */
export async function saveInterviewTemplateTx(tx: Tx, id: string | null, input: InterviewTemplateInput, userId: string): Promise<{ templateId: string; interviewerCount: number } | "interviewers" | null> {
  if (input.interviewerIds.length) {
    const active = await tx.select({ id: user.id }).from(user).where(and(inArray(user.id, input.interviewerIds), eq(user.active, true), inArray(user.appRole, CANDIDATE_VIEWERS)));
    if (active.length !== input.interviewerIds.length) return "interviewers";
  }
  const values = { name: input.name, typeId: input.typeId, lengthMinutes: input.lengthMinutes, place: input.place, interviewerNote: input.interviewerNote, scorecardItems: input.scorecardItems, updatedBy: userId, updatedAt: new Date() };
  const templateId = id ?? uuidv7();
  if (id) {
    const changed = await tx.update(schema.interviewTemplate).set(values).where(eq(schema.interviewTemplate.id, id)).returning({ id: schema.interviewTemplate.id });
    if (changed.length === 0) return null;
    await tx.delete(schema.interviewTemplateInterviewer).where(eq(schema.interviewTemplateInterviewer.templateId, id));
  } else {
    await tx.insert(schema.interviewTemplate).values({ id: templateId, createdBy: userId, ...values });
  }
  if (input.interviewerIds.length) {
    await tx.insert(schema.interviewTemplateInterviewer).values(input.interviewerIds.map((u) => ({ templateId, userId: u })));
  }
  return { templateId, interviewerCount: input.interviewerIds.length };
}

/** False when already gone. */
export async function deleteInterviewTemplateTx(tx: Tx, id: string): Promise<boolean> {
  const gone = await tx.delete(schema.interviewTemplate).where(eq(schema.interviewTemplate.id, id)).returning({ id: schema.interviewTemplate.id });
  return gone.length > 0;
}
