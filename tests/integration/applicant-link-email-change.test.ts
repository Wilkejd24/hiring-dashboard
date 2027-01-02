// Changing an applicant's email address ends their personal links.

import { describe, expect, it } from "vitest";
import { updateApplicant } from "@/data/access/candidates";
import { applicantLink } from "@/data/hiring/schema";
import { issueLinkTx } from "@/data/hiring/applicant-links";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, clearEmails, openRole } from "./helpers";
import { SAM, linkAgainPost, open, runTasks, tokensTo, setup, suiteHooks } from "./applicant-page-setup";

const live = async () => (await getDb().select().from(applicantLink)).filter((l) => !l.replacedAt).length;

async function twoApplications() {
  const { hm, applicationId } = await setup();
  const other = await openRole(hm, "Organist");
  const otherId = await addCandidateOk(hm, other.id, { name: SAM.name, email: SAM.email });
  for (const id of [applicationId, otherId]) await getDb().transaction((tx) => issueLinkTx(tx, id));
  const edit = async (fields: Record<string, unknown>) => {
    expect(await updateApplicant(hm, applicationId, { name: SAM.name, email: SAM.email, ...fields })).toMatchObject({ ok: true });
  };
  return { edit };
}

describe("an applicant's email address changes", () => {
  suiteHooks();

  it("ends the live links of all their applications, and link again reaches the new address", async () => {
    const { edit } = await twoApplications();
    await clearEmails();
    await linkAgainPost({ email: SAM.email, website: "" });
    await runTasks();
    const [old] = await tokensTo(SAM.email);
    expect(old).toBeTruthy();

    await edit({ email: "sam.new@example.org" });
    expect(await live()).toBe(0);
    expect((await open(old)).location).toBe("/my/expired");

    await clearEmails();
    await linkAgainPost({ email: "sam.new@example.org", website: "" });
    await runTasks();
    const tokens = await tokensTo("sam.new@example.org");
    expect(tokens).toHaveLength(2);
    expect((await open(tokens[0])).location).toBe("/my");
  });

  it("ends them when the address is removed", async () => {
    const { edit } = await twoApplications();
    await edit({ email: "" });
    expect(await live()).toBe(0);
  });

  it("ends nothing for a name, phone, source or capitals edit, or a first address", async () => {
    const { edit } = await twoApplications();
    const before = await live();
    await edit({ name: "Samuel Rivera", phone: "(616) 555-0100", source: "Walk-in", email: SAM.email.toUpperCase() });
    expect(await live()).toBe(before);

    await edit({ email: "" });
    await getDb().update(applicantLink).set({ replacedAt: null });
    const all = await live();
    await edit({ email: "sam.first@example.org" });
    expect(await live()).toBe(all);
  });
});
