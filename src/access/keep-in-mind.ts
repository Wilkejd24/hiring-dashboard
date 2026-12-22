import { fieldErrors } from "@/src/core/errors";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { keepInMindTx, keepSchema, listKeptTx, removeKeepInMindTx, type KeptPerson } from "@/src/hiring/keep-in-mind";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { withAccess, type Actor } from "./index";
import { canSee, roleScopeTx } from "./role-limit";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Story 16.8: the keep-in-mind list through the data access layer. Reading and
 * changing it need `candidate.manage`. Audit details hold ids and counts only,
 * never the note.
 */

export type { KeptPerson };

export async function keepInMind(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ added: boolean }>> {
  const record = { type: "application", id: applicationId };
  const refused = await permissionFirst<{ added: boolean }>(actor, "candidate.manage", "keep_in_mind.saved", record);
  if (refused) return refused;
  const parsed = keepSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  try {
    const saved = await withAccess<{ personId: string; added: boolean } | null>(
      actor,
      {
        permission: "candidate.manage",
        action: "keep_in_mind.saved",
        record: { type: "person", id: (r) => r.personId },
        details: (r) => ({ applicationId, added: r.added }),
      },
      (tx, a) => keepInMindTx(tx, applicationId, a.userId, parsed.data.note),
    );
    return saved ? ok({ added: saved.added }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

export async function removeFromKeepInMind(actor: Actor | null, personId: string): Promise<ActionResult<{ removed: boolean }>> {
  const refused = await permissionFirst<{ removed: boolean }>(actor, "candidate.manage", "keep_in_mind.removed", { type: "person", id: personId });
  if (refused) return refused;
  try {
    const removed = await withAccess<{ personId: string } | null>(
      actor,
      { permission: "candidate.manage", action: "keep_in_mind.removed", record: { type: "person", id: personId }, details: {} },
      (tx) => removeKeepInMindTx(tx, personId),
    );
    return ok({ removed: removed !== null });
  } catch (error) {
    return hiringResult(error);
  }
}

export async function listKeepInMind(actor: Actor | null): Promise<KeptPerson[]> {
  return withAccess<KeptPerson[]>(
    actor,
    { permission: "candidate.manage", action: "keep_in_mind.listed", record: { type: "person" }, details: (r) => ({ count: r.length }) },
    async (tx, viewer) => {
      const scope = await roleScopeTx(tx, viewer);
      return listKeptTx(tx, (roleId) => canSee(scope, roleId));
    },
  );
}
