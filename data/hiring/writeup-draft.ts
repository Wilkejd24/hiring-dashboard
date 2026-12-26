import { and, desc, eq, isNull } from "drizzle-orm";
import { document, documentText } from "@/data/core/schema";
import type { DraftInput } from "@/data/platform/ai-writeup-draft";
import type { Tx } from "@/data/platform/db";
import { getApplicationTx } from "./application-detail";
import { listNotesTx } from "./notes";
import * as schema from "./schema";
import { stageLabelText } from "./setup-definition";

/**
 * The input for an AI writeup draft (E03-REQ-09, AD-32). Only the candidate's
 * name, the role title, the current stage, the text of the application's
 * searchable documents that are not removed, and the staff notes: never
 * email, phone, rating, outcome reason, history, the access log, audit data or
 * committee data. Takes an open transaction and checks no permission: callers
 * reach it through `data/access/writeups.ts`.
 */

/** Document text sent, in total, newest document first. */
export const DRAFT_DOCUMENTS_MAX = 60_000;
/** Note text sent, in total, newest note first. */
export const DRAFT_NOTES_MAX = 20_000;

export type DraftSourceDocument = { fileName: string; text: string; uploadedAt: Date };
export type DraftSourceNote = { body: string; createdAt: Date };

export type DraftSource = {
  candidateName: string;
  roleTitle: string;
  stage: string;
  documents: DraftSourceDocument[];
  notes: DraftSourceNote[];
};

/** The input plus the counts the audit event records (ids and counts only, E03-REQ-55). */
export type BuiltDraftInput = {
  input: DraftInput;
  documentCount: number;
  noteCount: number;
  /** Some document or note text was cut to fit the caps. */
  truncated: boolean;
};

/** Keeps texts in order until `max` characters; the one that crosses is cut, the rest are left out. */
function capTexts<T>(items: T[], textOf: (item: T) => string, max: number): { kept: { item: T; text: string }[]; truncated: boolean } {
  const kept: { item: T; text: string }[] = [];
  let left = max;
  let truncated = false;
  for (const item of items) {
    const text = textOf(item).trim();
    if (!text) continue;
    if (left <= 0) {
      truncated = true;
      break;
    }
    if (text.length > left) {
      kept.push({ item, text: text.slice(0, left) });
      left = 0;
      truncated = true;
      continue;
    }
    kept.push({ item, text });
    left -= text.length;
  }
  return { kept, truncated };
}

/** Pure: sorts newest first and applies the caps. Empty texts are left out. */
export function buildDraftInput(source: DraftSource): BuiltDraftInput {
  const documents = [...source.documents].sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
  const notes = [...source.notes].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const docs = capTexts(documents, (d) => d.text, DRAFT_DOCUMENTS_MAX);
  const kept = capTexts(notes, (n) => n.body, DRAFT_NOTES_MAX);
  return {
    input: {
      candidateName: source.candidateName,
      roleTitle: source.roleTitle,
      stage: source.stage,
      documents: docs.kept.map(({ item, text }) => ({ fileName: item.fileName, text })),
      notes: kept.kept.map(({ text }) => text),
    },
    documentCount: docs.kept.length,
    noteCount: kept.kept.length,
    truncated: docs.truncated || kept.truncated,
  };
}

/** The application's searchable, not removed documents with their text, newest first. */
async function searchableDocumentsTx(tx: Tx, applicationId: string): Promise<DraftSourceDocument[]> {
  const rows = await tx
    .select({ fileName: document.fileName, text: documentText.body, uploadedAt: document.uploadedAt })
    .from(schema.applicationDocument)
    .innerJoin(document, eq(document.id, schema.applicationDocument.documentId))
    .innerJoin(documentText, eq(documentText.documentId, document.id))
    .where(
      and(
        eq(schema.applicationDocument.applicationId, applicationId),
        isNull(document.removedAt),
        eq(documentText.status, "searchable"),
      ),
    )
    .orderBy(desc(document.uploadedAt), desc(document.id));
  return rows.map((r) => ({ fileName: r.fileName, text: r.text ?? "", uploadedAt: r.uploadedAt }));
}

/** E03-REQ-09: the draft input for an application, or null when it is unknown. */
export async function draftInputTx(tx: Tx, applicationId: string): Promise<(BuiltDraftInput & { applicationId: string; roleId: string }) | null> {
  const app = await getApplicationTx(tx, applicationId);
  if (!app) return null;
  const [documents, notes] = [await searchableDocumentsTx(tx, app.id), await listNotesTx(tx, app.id)];
  const built = buildDraftInput({
    candidateName: app.person.name,
    roleTitle: app.role.title,
    stage: stageLabelText(app.stage),
    documents,
    notes: notes.map((n) => ({ body: n.body, createdAt: n.createdAt })),
  });
  return { ...built, applicationId: app.id, roleId: app.role.id };
}
