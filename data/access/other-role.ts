import { recordAuditEvent } from "@/data/core/audit";
import { fieldErrors, isUniqueViolation } from "@/data/core/errors";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { applicationIdSchema } from "@/data/hiring/candidates";
import {
  addToRoleTx,
  ALREADY_IN_ROLE,
  otherRoleSchema,
  otherRoleSourceTx,
  planFileCopiesTx,
  type AddedToRole,
  type FileCopy,
  type OtherRoleSource,
} from "@/data/hiring/other-role";
import { listRolesTx } from "@/data/hiring/role-list";
import { can } from "@/data/identity/permissions";
import { getDb } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertAccess, withAccess, type Actor } from "./index";
import { canSee, roleScopeTx } from "./role-limit";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";
import { extractDocumentText } from "./text-extraction";

/**
 * Story 16.8: "Add to another role" through the data access layer. Needs
 * `candidate.manage`, and `application.move` as well to end the original.
 * Audit details hold ids and counts only, never the reason.
 */

export type OtherRoleOptions = Omit<OtherRoleSource, "inRoles" | "personId"> & {
  /** Open and On hold roles. `applicationId` set: the person is already in it. */
  roles: { id: string; title: string; applicationId: string | null }[];
  canEnd: boolean;
};

export async function otherRoleOptions(actor: Actor | null, applicationId: string): Promise<ActionResult<OtherRoleOptions>> {
  const record = { type: "application", id: applicationId };
  const refused = await permissionFirst<OtherRoleOptions>(actor, "candidate.manage", "application.viewed", record);
  if (refused) return refused;
  try {
    const user = await assertAccess(actor, { permission: "candidate.manage", action: "application.viewed", record });
    // Read only; the profile's own `application.viewed` covers it.
    const options = await getDb().transaction(async (tx) => {
      const source = await otherRoleSourceTx(tx, applicationId);
      if (!source) return null;
      // A limited role this user is not on is neither offered nor named.
      const scope = await roleScopeTx(tx, user);
      const roles = (await listRolesTx(tx))
        .filter((r) => (r.status === "open" || r.status === "on_hold") && r.id !== source.roleId && canSee(scope, r.id))
        .map((r) => ({ id: r.id, title: r.title, applicationId: source.inRoles[r.id] ?? null }));
      const { ended, files, answers, notes, roleId } = source;
      return { roleId, ended, files, answers, notes, roles, canEnd: !ended && can(user, "application.move") };
    });
    return options ? ok(options) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

const COPY_FAILED = "A file couldn't be copied, so nothing was added. Try again, or leave the files off.";

async function copyFiles(copies: FileCopy[], written: string[]): Promise<boolean> {
  const store = getFileStore();
  for (const c of copies) {
    const found = await store.get(c.fromKey);
    if (!found) return false;
    const bytes = new Uint8Array(await new Response(found.body).arrayBuffer());
    written.push(c.toKey);
    await store.put(c.toKey, bytes, { contentType: found.contentType, size: bytes.byteLength });
  }
  return true;
}

async function removeFiles(keys: string[]) {
  for (const key of keys) {
    try {
      await getFileStore().delete(key);
    } catch (error) {
      console.error("other_role.orphan_file", errorFields(error));
    }
  }
}

export async function addToOtherRole(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ applicationId: string; roleId: string }>> {
  type Result = { applicationId: string; roleId: string };
  const record = { type: "application", id: applicationId };
  const refused = await permissionFirst<Result>(actor, "candidate.manage", "application.added_to_role", record);
  if (refused) return refused;
  const parsed = otherRoleSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (parsed.data.endOriginal) {
    const denied = await permissionFirst<Result>(actor, "application.move", "application.withdrew", record);
    if (denied) return denied;
  }
  const hidden = await permissionFirst<Result>(actor, "candidate.manage", "application.added_to_role", { type: "role", id: parsed.data.roleId });
  if (hidden) return hidden;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);

  const written: string[] = [];
  try {
    // Files are copied before the rows are written, outside any transaction; a failure removes them.
    let copies: FileCopy[] = [];
    if (parsed.data.files) {
      const source = await getDb().transaction((tx) => otherRoleSourceTx(tx, applicationId));
      if (!source) return fail("not_found", APPLICATION_NOT_FOUND);
      // Refuse early what the transaction would refuse, before copying anything.
      if (source.inRoles[parsed.data.roleId]) return fail("duplicate_application", ALREADY_IN_ROLE, { roleId: ALREADY_IN_ROLE });
      copies = await getDb().transaction((tx) => planFileCopiesTx(tx, applicationId));
      if (!(await copyFiles(copies, written))) {
        await removeFiles(written);
        return fail("save_failed", COPY_FAILED);
      }
    }
    const added = await withAccess<AddedToRole | null>(
      actor,
      {
        permission: "candidate.manage",
        action: "application.added_to_role",
        record: { type: "application", id: (a) => a.applicationId },
        details: (a) => ({
          roleId: a.roleId,
          personId: a.personId,
          fromApplicationId: a.fromApplicationId,
          fromRoleId: a.fromRoleId,
          documentCount: a.documents,
          noteCount: a.notes,
          answers: a.answers,
          ended: a.ended,
        }),
      },
      async (tx, a) => {
        const result = await addToRoleTx(tx, applicationId, a.userId, parsed.data, copies);
        // Ending the original is a move of its own, with its own event.
        if (result?.ended) {
          await recordAuditEvent(tx, {
            actorUserId: a.userId,
            action: "application.withdrew",
            outcome: "allowed",
            recordType: "application",
            recordId: applicationId,
            details: { roleId: result.fromRoleId, outcome: "withdrew" },
          });
        }
        return result;
      },
    );
    if (!added) {
      await removeFiles(written);
      return fail("not_found", ROLE_NOT_FOUND);
    }
    for (const id of added.pendingText) await extractDocumentText(id);
    return ok({ applicationId: added.applicationId, roleId: added.roleId });
  } catch (error) {
    await removeFiles(written);
    if (isUniqueViolation(error)) return fail("duplicate_application", ALREADY_IN_ROLE, { roleId: ALREADY_IN_ROLE });
    return hiringResult(error);
  }
}
