/**
 * The data access layer (AD-4): the one gate for protected data. Every call
 * checks the actor's permission, records refusals, runs the read or change,
 * and records it in the same transaction (INV-1, INV-9).
 */

export type { DbOrTx } from "@/data/core/audit";
export type { Tx } from "@/data/platform/db";
export {
  actorFromSession,
  APPLICANT_LINK_ACTOR,
  COMMS_ACTOR,
  INTAKE_PRUNE_ACTOR,
  POSTS_WRITE_ACTOR,
  PUBLIC_ACTOR,
  RETENTION_JOB_ACTOR,
  TEXT_EXTRACTION_ACTOR,
  type Actor,
  type ApplicantActor,
  type LinkActor,
  type PublicActor,
  type SystemActor,
  type UserActor,
} from "./actors";
export { AccessRefusedError, assertAccess, isAccessRefused, withAccess, withCountAccess, type AccessRequest } from "./staff-gate";
export { recordSystemEvent } from "./system-events";
export { isLinkDead, LinkDeadError, withLinkAccess, type LinkAccessRequest } from "./link-gate";
