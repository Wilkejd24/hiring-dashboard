/**
 * A refusal decided by a hiring rule (not a permission): the transaction rolls
 * back and no audit event is written. `details` carries what the page needs
 * to act on the refusal (ids, or the name of a conflicting applicant); it is
 * returned to the page only and never written to the audit log.
 */
export class HiringInputError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
    readonly details?: Record<string, string>,
  ) {
    super(message);
    this.name = "HiringInputError";
  }
}

export function isHiringInputError(error: unknown): error is HiringInputError {
  return error instanceof HiringInputError;
}
