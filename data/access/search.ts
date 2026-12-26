import * as z from "zod";
import { fail, ok, type ActionResult } from "@/data/core/result";
import {
  MAX_QUERY,
  MIN_QUERY,
  searchCandidatesTx,
  searchRolesTx,
  type SearchResult,
  type SearchRole,
  type SearchSnippet,
} from "@/data/hiring/search";
import { canSee, roleScopeTx } from "./role-limit";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Candidate search through the data access layer (E02-REQ-37..39, 42, 43,
 * 50, AD-4, AD-18). Needs `candidate.search` (hiring manager, admin,
 * interviewer: everyone gets the same results and snippets). Each search
 * records `candidate.searched` with only the role filter, the result
 * application ids and a count, never the search words (AD-15). A query under
 * 2 characters runs nothing and records nothing.
 */

export type { SearchResult, SearchRole, SearchSnippet };

export const TOO_SHORT_MESSAGE = "Type at least 2 characters.";
export const SEARCH_FAILED_MESSAGE = "Search isn't working right now. Try again.";

export type SearchOutcome =
  | { status: "too_short" }
  | { status: "done"; q: string; roleId: string | null; results: SearchResult[]; roles: SearchRole[] };

/** `q` trimmed (anything but text is empty); `role` trimmed, or null for all roles. */
function readInput(input: unknown): { q: string; role: string | null } {
  const raw = (input && typeof input === "object" ? input : {}) as { q?: unknown; role?: unknown };
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const role = typeof raw.role === "string" && raw.role.trim() ? raw.role.trim() : null;
  return { q, role };
}

/** `role` is a role id, or empty for all roles; an unknown role finds nothing. */
export async function searchCandidates(actor: Actor | null, input: unknown): Promise<ActionResult<SearchOutcome>> {
  const { q, role } = readInput(input);
  if (q.length < MIN_QUERY) return ok({ status: "too_short" });

  const refused = await permissionFirst<SearchOutcome>(actor, "candidate.search", "candidate.searched", { type: "application" });
  if (refused) return refused;
  if (q.length > MAX_QUERY) return fail("invalid_input", "Keep the search under 200 characters.", { q: "Keep the search under 200 characters." });
  const roleId = role !== null && z.uuid().safeParse(role).success ? role : null;
  const unknownRole = role !== null && roleId === null;

  try {
    const found = await withAccess<{ results: SearchResult[]; roles: SearchRole[] }>(
      actor,
      {
        permission: "candidate.search",
        action: "candidate.searched",
        record: { type: "application" },
        details: (r) => ({
          roleId: unknownRole ? null : roleId,
          applicationIds: r.results.map((x) => x.applicationId),
          count: r.results.length,
        }),
      },
      async (tx, a) => {
        const scope = await roleScopeTx(tx, a);
        const except = { roleIds: [...scope.hiddenRoleIds], applicationIdsKept: [...scope.invitedApplicationIds] };
        return {
          results: unknownRole ? [] : await searchCandidatesTx(tx, { q, roleId }, except),
          roles: (await searchRolesTx(tx)).filter((r) => canSee(scope, r.id)),
        };
      },
    );
    return ok({ status: "done", q, roleId: unknownRole ? role : roleId, ...found });
  } catch (error) {
    return hiringResult(error);
  }
}
