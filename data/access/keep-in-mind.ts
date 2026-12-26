import { fieldErrors, NotPermittedError } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { keepInMindTx, keepSchema, listKeptTx, removeKeepInMindTx, type KeptPerson } from "@/data/hiring/keep-in-mind";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { withAccess, type Actor } from "./index";
import { canSee, LIMITED_RULE, roleScopeTx, seesAllApplications } from "./role-limit";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Story 16.8: the keep-in-mind list through the data access layer. Reading and
 * changing it need `candidate.manage`. Audit details hold ids and counts only,
 * never the note.
 */

export type { KeptPerson };

/** Epic 16 story 2: the mark and its note belong to every application the person has, so changing them needs all to be visible. */
export const TEAM_KEEPS = "Only an admin or the hiring team can change this person's keep-in-mind mark.";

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
      async (tx, a) => {
        const marked = await keepInMindTx(tx, applicationId, a.userId, parsed.data.note);
        // The mark is shared by all the person's applications (a refusal rolls it back).
        if (marked && !(await seesAllApplications(tx, a, marked.personId))) throw new NotPermittedError(LIMITED_RULE, TEAM_KEEPS);
        return marked;
      },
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
      async (tx, a) => {
        const gone = await removeKeepInMindTx(tx, personId);
        if (gone && !(await seesAllApplications(tx, a, gone.personId))) throw new NotPermittedError(LIMITED_RULE, TEAM_KEEPS);
        return gone;
      },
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
      const kept = await listKeptTx(tx, (roleId) => canSee(scope, roleId));
      if (scope.hiddenRoleIds.size === 0) return kept;
      const shown: KeptPerson[] = [];
      for (const k of kept) shown.push(k.note === null || (await seesAllApplications(tx, viewer, k.personId)) ? k : { ...k, note: null });
      return shown;
    },
  );
}
