/** The column shapes the receipt tables share. */

import { sql } from "drizzle-orm";
import { date, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "../core/schema";

export const utc = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
export const day = (name: string) => date(name, { mode: "string" });
export const listOf = (values: readonly (string | number)[]) => sql.raw(values.map((v) => (typeof v === "number" ? v : `'${v}'`)).join(", "));
export const createdAt = () => utc("created_at").notNull().defaultNow();
export const updatedAt = () => utc("updated_at").notNull().defaultNow();
export const id = () => uuid("id").primaryKey();
export const owner = () => uuid("owner_id").notNull().references(() => user.id);
export const oldId = () => text("old_id").unique();
