// The questions and answers on every new hire's page.

import { ok, type ActionResult } from "@/data/core/result";
import { goodToKnowSchema, goodToKnowTx, saveGoodToKnowTx, type GoodToKnow } from "@/data/hiring/hire-page";
import { getDb } from "@/data/platform/db";
import { withAccess, assertAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";
import { PERMISSION, invalid } from "./onboarding-templates";

// Good to know (story 20.1) -------------------------------------------------------------------------------------------

/** The questions and answers on every new hire's page. */
export async function getGoodToKnow(actor: Actor | null): Promise<GoodToKnow> {
  await assertAccess(actor, { permission: PERMISSION, action: "onboarding.good_to_know.read", record: { type: "onboarding_good_to_know" } });
  return getDb().transaction((tx) => goodToKnowTx(tx));
}

/** Replaces the whole list. Event `onboarding.good_to_know.saved` with the count only, never the text. */
export async function saveGoodToKnow(actor: Actor | null, input: unknown): Promise<ActionResult<{ saved: true }>> {
  const action = "onboarding.good_to_know.saved";
  const record = { type: "onboarding_good_to_know" };
  const refused = await permissionFirst<{ saved: true }>(actor, PERMISSION, action, record);
  if (refused) return refused;
  const parsed = goodToKnowSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    await withAccess<{ itemCount: number }>(actor, { permission: PERMISSION, action, record, details: (r) => ({ itemCount: r.itemCount }) }, (tx, a) =>
      saveGoodToKnowTx(tx, a.userId, parsed.data),
    );
    return ok({ saved: true as const });
  } catch (error) {
    return hiringResult(error);
  }
}
