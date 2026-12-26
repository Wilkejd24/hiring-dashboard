// How many files a message carries, and how many of them were removed since.

import { sql } from "drizzle-orm";
import { document } from "@/data/core/schema";
import * as hiring from "@/data/hiring/schema";
import * as schema from "../schema";

export const attachmentCount = sql<number>`(select count(*)::int from ${schema.messageAttachment} a where a.message_id = ${schema.message.id})`;
export const missingAttachmentCount = sql<number>`(select count(*)::int from ${schema.messageAttachment} a
  left join ${document} d on d.id = a.document_id
  left join ${hiring.companyFile} c on c.id = a.company_file_id
  where a.message_id = ${schema.message.id} and (d.removed_at is not null or c.removed_at is not null))`;
