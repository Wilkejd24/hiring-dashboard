import { sql } from "drizzle-orm";
import { document } from "@/data/core/schema";
import * as schema from "./schema";

/**
 * Whether the `document` row in the query is a completed questionnaire staff
 * attached to a step. Its own module: documents, share links and other-role
 * all ask, and they import one another.
 */
export const isQuestionnaireFileSql = sql<boolean>`exists (select 1 from ${schema.stepSubmission} where ${schema.stepSubmission.documentId} = ${document.id})`;
