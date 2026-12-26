// Revokes a Google token without letting a failure change the answer.

import { revoke } from "@/data/platform/google-calendar/authorization";
import { googleErrorKind } from "@/data/platform/google-calendar/errors";

/** A failed revoke is logged by kind and never changes the answer (E14-REQ-05). */
export async function revokeQuietly(token: string): Promise<boolean> {
  try {
    await revoke(token);
    return true;
  } catch (caught) {
    const kind = googleErrorKind(caught);
    console.warn("calendar.revoke_failed", { kind });
    return false;
  }
}
