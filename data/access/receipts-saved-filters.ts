/** The named filters a person keeps for My receipts (story 21.12). */

import { eq } from "drizzle-orm";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { type Tx } from "@/data/platform/db";
import { readSavedFilters, savedFilterSchema, SAVED_FILTER_NAME_MAX, SAVED_FILTERS_MAX, type SavedFilter } from "@/data/receipts/list-filters";
import { receiptPerson } from "@/data/receipts/schema";
import { type Actor } from "./index";
import { own } from "./receipts-own";

async function savedFiltersTx(tx: Tx, userId: string, lock = false) {
  const query = tx.select({ saved: receiptPerson.savedFilters }).from(receiptPerson).where(eq(receiptPerson.userId, userId));
  const [row] = await (lock ? query.for("update") : query);
  return readSavedFilters(row?.saved);
}

export async function listSavedFilters(actor: Actor | null): Promise<SavedFilter[]> {
  return (await own(actor, "receipt_person.filters_viewed", null, (tx, a) => savedFiltersTx(tx, a.userId))) ?? [];
}

async function changeSavedFilters(actor: Actor | null, action: string, change: (saved: SavedFilter[]) => SavedFilter[] | string): Promise<ActionResult<{ saved: SavedFilter[] }>> {
  const done = await own<ActionResult<{ saved: SavedFilter[] }>>(actor, action, null, async (tx, a) => {
    // The row is made first, so that two presses wait for each other on it.
    await tx.insert(receiptPerson).values({ userId: a.userId }).onConflictDoNothing();
    const next = change(await savedFiltersTx(tx, a.userId, true));
    if (typeof next === "string") return fail("invalid", next);
    await tx.update(receiptPerson).set({ savedFilters: next, updatedAt: new Date() }).where(eq(receiptPerson.userId, a.userId));
    return ok({ saved: next });
  });
  return done ?? fail("not_found", "Receipts isn't available.");
}

/** The same name again replaces it, as in the old app. */
export async function saveFilter(actor: Actor | null, input: unknown) {
  const parsed = savedFilterSchema.safeParse(input);
  if (!parsed.success) return fail<{ saved: SavedFilter[] }>("invalid", `Give the filter a name of up to ${SAVED_FILTER_NAME_MAX} characters.`);
  const filter = parsed.data;
  return changeSavedFilters(actor, "receipt_person.filter_saved", (saved) => {
    const at = saved.findIndex((s) => s.name === filter.name);
    if (at >= 0) return saved.with(at, filter);
    return saved.length >= SAVED_FILTERS_MAX ? `You can keep up to ${SAVED_FILTERS_MAX} filters. Delete one first.` : [...saved, filter];
  });
}

export async function deleteFilter(actor: Actor | null, name: string) {
  return changeSavedFilters(actor, "receipt_person.filter_deleted", (saved) => saved.filter((s) => s.name !== name));
}
