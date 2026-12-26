import * as z from "zod";
import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import {
  createShareLinkSchema,
  linkApplicationsSchema,
  shareLinkIdSchema,
} from "@/data/hiring/share-link-input";
import {
  createShareLinkTx,
  revokeShareLinkTx,
  setLinkApplicationsTx,
  type CreatedShareLink,
  type LinkApplicationsChange,
  type RevokedLink,
} from "@/data/hiring/share-links";
import {
  listRoleLinksTx,
  type RoleShareLinks,
  type ShareLinkItem,
} from "@/data/hiring/share-link-list";
import { roleIdSchema } from "@/data/hiring/roles";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";

/**
 * Share links for staff (story 3.3, E03-REQ-15..25, 35, 51..53, AD-24).
 * Creating, changing picks and revoking need `share_link.manage` (hiring
 * manager, admin): an interviewer is refused and the refusal recorded.
 * Listing needs `candidate.view` (interviewers too). Audit details hold ids
 * and counts only: never the token, its hash, the label or viewer names (AD-4).
 */

export type { RoleShareLinks, ShareLinkItem };

export const LINK_NOT_FOUND = "This link isn't available.";

/** The share address (AD-26): the token in the fragment, never in a path or query. */
export function shareAddress(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/r#${token}`;
}

const invalid = <T>(error: z.ZodError) => fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));

export type NewShareLink = { id: string; token: string; applicationCount: number };

/**
 * E03-REQ-15..19: creates an Active link with the picked open candidates of
 * an Open or On hold role. Event `share_link.created` (role id, application
 * ids, count). The token is returned once, for the one-time address.
 */
export async function createShareLink(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<NewShareLink>> {
  const refused = await permissionFirst<NewShareLink>(actor, "share_link.manage", "share_link.created", { type: "share_link" });
  if (refused) return refused;
  const parsed = createShareLinkSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    const created = await withAccess<CreatedShareLink | null>(
      actor,
      {
        permission: "share_link.manage",
        action: "share_link.created",
        record: { type: "share_link", id: (l) => l.id },
        details: (l) => ({ roleId: l.roleId, applicationIds: l.applicationIds, applicationCount: l.applicationIds.length }),
      },
      (tx, a) => createShareLinkTx(tx, roleId, a.userId, parsed.data),
    );
    return created ? ok({ id: created.id, token: created.token, applicationCount: created.applicationIds.length }) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E03-REQ-18, 19, 23: adds and removes picks. A revoked link, another role's
 * application, or a Declined or Withdrew one refuses the whole change.
 * Event `share_link.candidates_changed` (added and removed ids, count); no
 * change records nothing.
 */
export async function setShareLinkCandidates(actor: Actor | null, linkId: string, input: unknown): Promise<ActionResult<{ applicationCount: number }>> {
  const record = { type: "share_link", id: linkId };
  const refused = await permissionFirst<{ applicationCount: number }>(actor, "share_link.manage", "share_link.candidates_changed", record);
  if (refused) return refused;
  const parsed = linkApplicationsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!shareLinkIdSchema.safeParse(linkId).success) return fail("not_found", LINK_NOT_FOUND);
  try {
    let unchanged: LinkApplicationsChange | null = null;
    const change = await withAccess<LinkApplicationsChange | null>(
      actor,
      {
        permission: "share_link.manage",
        action: "share_link.candidates_changed",
        record,
        details: (c) => ({ roleId: c.roleId, added: c.added, removed: c.removed, applicationCount: c.applicationCount }),
      },
      async (tx, a) => {
        const result = await setLinkApplicationsTx(tx, linkId, a.userId, parsed.data);
        if (result && result.added.length === 0 && result.removed.length === 0) {
          unchanged = result;
          return null;
        }
        return result;
      },
    );
    const done: LinkApplicationsChange | null = change ?? unchanged;
    return done ? ok({ applicationCount: done.applicationCount }) : fail("not_found", LINK_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/** E03-REQ-21, 23: revokes an Active link at once. Event `share_link.revoked` (`reason: "revoked"`). */
export async function revokeShareLink(actor: Actor | null, linkId: string): Promise<ActionResult<{ linkId: string }>> {
  const record = { type: "share_link", id: linkId };
  const refused = await permissionFirst<{ linkId: string }>(actor, "share_link.manage", "share_link.revoked", record);
  if (refused) return refused;
  if (!shareLinkIdSchema.safeParse(linkId).success) return fail("not_found", LINK_NOT_FOUND);
  try {
    const revoked = await withAccess<RevokedLink | null>(
      actor,
      {
        permission: "share_link.manage",
        action: "share_link.revoked",
        record,
        details: (r) => ({ roleId: r.roleId, reason: "revoked", applicationCount: r.applicationCount }),
      },
      (tx, a) => revokeShareLinkTx(tx, linkId, a.userId),
    );
    return revoked ? ok({ linkId: revoked.linkId }) : fail("not_found", LINK_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E03-REQ-24, 35, 53: the role's links with label, status, candidate count,
 * viewers' names with first and last open, and how many of the role's
 * candidates link holders opened. Event `share_link.listed` (count). Null
 * when the role is unknown.
 */
export async function listShareLinks(actor: Actor | null, roleId: string): Promise<RoleShareLinks | null> {
  return withAccess<RoleShareLinks | null>(
    actor,
    {
      permission: "candidate.view",
      action: "share_link.listed",
      record: { type: "role", id: roleId },
      details: (r) => ({ count: r.links.length, openedCount: r.openedCount }),
    },
    (tx) => listRoleLinksTx(tx, roleId),
  );
}
