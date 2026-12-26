// Shared setup for the user tests.

import { beforeEach } from "vitest";
import { actorFor, addUser, clearEmails, resetDatabase } from "./helpers";

export const ADMIN = "admin@example.org";

export async function setup() {
  const adminRow = await addUser({ email: ADMIN, name: "Ada Admin", appRole: "admin" });
  return { adminRow, admin: actorFor(adminRow) };
}

export function suiteHooks() {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
  });
}
