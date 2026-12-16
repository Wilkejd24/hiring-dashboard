import { assertAccess, type Actor } from "./index";
import { listJobs } from "./public";

/**
 * Epic 13, story 13.2 (E13-REQ-12): what Settings > Website needs, the
 * departments of the roles the careers page lists. `role.manage` only; a
 * refusal is recorded and thrown like the other Settings pages. Church
 * content, not applicant data: a read records no allowed event.
 */
export async function listWebsiteDepartments(actor: Actor | null): Promise<string[]> {
  await assertAccess(actor, { permission: "role.manage", action: "website_kit.viewed", record: { type: "website_kit" } });
  const jobs = await listJobs();
  const names = new Map<string, string>();
  for (const job of jobs) {
    const name = job.department?.trim();
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}
