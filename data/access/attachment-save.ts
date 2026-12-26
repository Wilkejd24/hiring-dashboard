import { and, eq, isNull, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { communicationAttachment } from "@/data/communications/attachment-schema";
import { SPOTS, type Spot } from "@/data/communications/attachment-kinds";
import { ATTACHMENT_NOTE_MAX, BAD_LINK, cleanLink, FILE_GONE, PER_SPOT, SPOT_FULL, type AttachmentsInput } from "@/data/communications/attachment-model";
import { dropAttachmentsTx, listAttachments, onRequest } from "@/data/communications/attachments";
import type { Tx } from "@/data/platform/db";
import { handles, Refusal } from "./communications";
import type { UserActor } from "./index";

/**
 * Story 22.13: putting what was sent onto a request, and taking out what was removed. The caller has decided the person
 * may, and holds the request row's lock, so two people at the limit take turns. Gives back the stored files to delete
 * once the transaction commits.
 */

const MOST_SENT = 100;
const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;

type Rules = {
  /** Inspiration is kept only for a request that asks for design. */
  design: boolean;
  /** Whether what is already there may have its note changed (the asker's "Change it"). */
  notes: boolean;
};

export async function saveAttachmentsTx(tx: Tx, actor: UserActor, requestId: string, input: AttachmentsInput | undefined, rules: Rules): Promise<string[]> {
  if (!input) return [];
  const problems: Record<string, string> = {};
  const given = (Array.isArray(input.items) ? input.items.slice(0, MOST_SENT) : []).filter((i) => i && SPOTS.includes(i.spot));
  const removed = (Array.isArray(input.removed) ? input.removed.slice(0, MOST_SENT) : []).filter(isId);
  const mineUnsent = (id: string) => and(eq(communicationAttachment.id, id), eq(communicationAttachment.addedBy, actor.userId), isNull(communicationAttachment.requestId));
  const dropped: string[] = [];
  // The request page's rule too: whoever added it, or whoever handles requests. Anything else stays.
  const theirs = handles(actor) ? undefined : eq(communicationAttachment.addedBy, actor.userId);
  if (removed.length > 0) dropped.push(...(await dropAttachmentsTx(tx, and(onRequest(requestId, removed), theirs))));
  if (!rules.design) {
    dropped.push(...(await dropAttachmentsTx(tx, and(onRequest(requestId), eq(communicationAttachment.spot, "inspiration")))));
    for (const item of given) if (item.spot === "inspiration" && isId(item.id)) dropped.push(...(await dropAttachmentsTx(tx, mineUnsent(item.id))));
  }

  const there = await listAttachments(tx, [requestId]);
  const count: Record<Spot, number> = { inspiration: 0, extra: 0 };
  for (const row of there) count[row.spot as Spot] += 1;
  let position = there.reduce((max, r) => Math.max(max, r.position + 1), 0);

  for (const item of given) {
    if ((!rules.design && item.spot === "inspiration") || removed.includes(item.id ?? "")) continue;
    const key = `attachment-${isId(item.id) ? item.id : "link"}`;
    const note = typeof item.note === "string" ? item.note.trim() : "";
    if (note.length > ATTACHMENT_NOTE_MAX) {
      problems[key] = `Keep this under ${ATTACHMENT_NOTE_MAX} characters.`;
      continue;
    }
    if (item.id === undefined) {
      const link = cleanLink(item.link);
      if (!link) {
        problems[key] = BAD_LINK;
        continue;
      }
      await tx.insert(communicationAttachment).values({ id: uuidv7(), requestId, spot: item.spot, position: position++, link, note, addedBy: actor.userId, createdAt: sql`clock_timestamp()` });
      count[item.spot] += 1;
      continue;
    }
    const kept = there.find((r) => r.id === item.id);
    if (kept) {
      if (rules.notes && kept.note !== note) await tx.update(communicationAttachment).set({ note }).where(eq(communicationAttachment.id, kept.id));
      continue;
    }
    // Only a file this person picked and has not sent, in the spot it went up to: its kind was checked for that one.
    const [claimed] = isId(item.id)
      ? await tx.update(communicationAttachment).set({ requestId, note, position: position++, createdAt: sql`clock_timestamp()` }).where(and(mineUnsent(item.id), eq(communicationAttachment.spot, item.spot))).returning({ spot: communicationAttachment.spot })
      : [];
    if (!claimed) problems[key] = FILE_GONE;
    else count[claimed.spot as Spot] += 1;
  }

  // Only a spot something went into can be refused: one already over stays readable and changeable.
  for (const spot of SPOTS) if (count[spot] > PER_SPOT && given.some((i) => i.spot === spot && !there.some((r) => r.id === i.id))) problems[`attachments-${spot}`] = SPOT_FULL;
  if (Object.keys(problems).length > 0) throw new Refusal("invalid_input", "Check the highlighted fields.", problems);
  return dropped;
}
