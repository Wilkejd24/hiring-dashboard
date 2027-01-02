// The candidate profile: the file link a role saves, and the permanent address that forwards to it.

import { beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/(apply)/jobs/[roleId]/profile/route";
import { getJob, getProfileFile } from "@/data/access/public";
import { changeRoleStatus, getRole, updateRolePublic } from "@/data/access/roles";
import { profilePath } from "@/data/hiring/profile-link";
import { rolePublicSchema } from "@/data/hiring/role-input";
import { setHumanCheckForTests } from "@/data/platform/captcha";
import { actorFor, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

const PUBLIC = { publicDescription: "Lead Sunday worship.", takesApplications: true };
const FILE = "https://files.example.org/profile-v1.pdf";
const visit = (roleId: string) => GET(new Request(`http://localhost${profilePath(roleId)}`), { params: Promise.resolve({ roleId }) });

describe("a role's candidate profile link", () => {
  beforeEach(async () => {
    await resetDatabase();
    setHumanCheckForTests(async () => "skipped");
  });

  async function setup() {
    const hm = actorFor(await addUser({ email: "petra.manager@example.org", name: "Petra Manager" }));
    return { hm, role: await openRole(hm, "Worship Leader") };
  }

  it("takes a full https link only, and stores a blank as none", () => {
    const parse = (profileFile: string) => rolePublicSchema.safeParse({ ...PUBLIC, profileFile });
    expect(parse(`  ${FILE} `).data?.profileFile).toBe(FILE);
    expect(parse("   ").data?.profileFile).toBeNull();
    // A header can't carry these letters, so they are stored the way a browser sends them.
    expect(parse("https://files.example.org/perfil-año-“v1”.pdf").data?.profileFile).toBe("https://files.example.org/perfil-a%C3%B1o-%E2%80%9Cv1%E2%80%9D.pdf");
    for (const bad of ["http://files.example.org/a.pdf", "files.example.org/a.pdf", "javascript:alert(1)", "https://localhost/a.pdf", "https://user:pw@files.example.org/a.pdf", "https://files.example.org/a b.pdf", `https://files.example.org/${"a".repeat(500)}`]) {
      expect(parse(bad).success, bad).toBe(false);
    }
  });

  it("forwards the permanent address to the saved file, and to the new file as soon as it changes", async () => {
    const { hm, role } = await setup();
    expect((await updateRolePublic(hm, role.id, { ...PUBLIC, profileFile: FILE })).ok).toBe(true);
    expect((await getRole(hm, role.id))?.role.profileFile).toBe(FILE);
    expect(await getJob(role.id)).toMatchObject({ hasProfile: true });

    const first = await visit(role.id);
    expect(first.status).toBe(302);
    expect(first.headers.get("Location")).toBe(FILE);
    expect(first.headers.get("Cache-Control")).toBe("no-store");

    const next = "https://files.example.org/profile-v2.pdf";
    await updateRolePublic(hm, role.id, { ...PUBLIC, profileFile: next });
    expect((await visit(role.id)).headers.get("Location")).toBe(next);

    // The audit names the field; the address itself is not copied into it.
    const updated = (await auditEvents()).filter((e) => e.action === "role.updated").at(-1)!;
    expect((updated.details as { fields: string[] }).fields).toEqual(["profileFile"]);
    expect(JSON.stringify(updated.details)).not.toContain("files.example.org");
  });

  it("keeps the saved file when a save leaves the field out, and clears it on a blank", async () => {
    const { hm, role } = await setup();
    await updateRolePublic(hm, role.id, { ...PUBLIC, profileFile: FILE });
    await updateRolePublic(hm, role.id, { ...PUBLIC, publicDescription: "Lead worship." });
    expect(await getProfileFile(role.id)).toBe(FILE);
    await updateRolePublic(hm, role.id, { ...PUBLIC, publicDescription: "Lead worship.", profileFile: "" });
    expect(await getProfileFile(role.id)).toBeNull();
    expect(await getJob(role.id)).toMatchObject({ hasProfile: false });
    expect((await visit(role.id)).status).toBe(404);
  });

  it("is a 404 for a role that is not listed, an unknown role and a bad id", async () => {
    const { hm, role } = await setup();
    await updateRolePublic(hm, role.id, { ...PUBLIC, profileFile: FILE });
    expect((await changeRoleStatus(hm, role.id, { to: "on_hold" })).ok).toBe(true);
    expect((await visit(role.id)).status).toBe(404);
    expect((await visit("00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await visit("not-an-id")).status).toBe(404);
  });
});
