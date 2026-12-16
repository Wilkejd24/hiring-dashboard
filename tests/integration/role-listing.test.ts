import { beforeEach, describe, expect, it } from "vitest";
import { getJob, listJobs } from "@/src/access/public";
import { getRole, updateRolePublic } from "@/src/access/roles";
import { employmentTypeLabel, EMPLOYMENT_TYPES, LISTING_FIELD_MAX_LENGTH } from "@/src/hiring/model";
import { rolePublicSchema } from "@/src/hiring/roles";
import { setHumanCheckForTests } from "@/src/platform/captcha";
import { actorFor, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

const PUBLIC = { publicDescription: "Lead Sunday worship.", takesApplications: true };

describe("E11-REQ-05 role listing fields", () => {
  beforeEach(async () => {
    await resetDatabase();
    setHumanCheckForTests(async () => "skipped");
  });

  async function setup() {
    const hm = actorFor(await addUser({ email: "petra.manager@example.org", name: "Petra Manager" }));
    const role = await openRole(hm, "Worship Leader");
    return { hm, role };
  }

  it("keeps the type list in order with its labels and an 80 character limit", () => {
    expect(EMPLOYMENT_TYPES.map((t) => t.label)).toEqual(["Full-time", "Part-time", "Contract", "Temporary", "Internship"]);
    expect(employmentTypeLabel("part_time")).toBe("Part-time");
    expect(employmentTypeLabel("nonsense")).toBeNull();
    expect(LISTING_FIELD_MAX_LENGTH).toBe(80);
  });

  it("saves the three fields, shows them on the job row and the job page, and the audit lists their names only", async () => {
    const { hm, role } = await setup();
    const saved = await updateRolePublic(hm, role.id, { ...PUBLIC, department: "  Worship and Arts ", location: "Main campus", employmentType: "full_time" });
    expect(saved.ok).toBe(true);

    const [row] = await listJobs();
    expect(row).toMatchObject({ id: role.id, department: "Worship and Arts", location: "Main campus", employmentType: "full_time" });
    expect(await getJob(role.id)).toMatchObject({ department: "Worship and Arts", location: "Main campus", employmentType: "full_time" });

    const page = await getRole(hm, role.id);
    expect(page?.role).toMatchObject({ department: "Worship and Arts", location: "Main campus", employmentType: "full_time" });
    expect(page?.listingSuggestions).toEqual({ departments: ["Worship and Arts"], locations: ["Main campus"] });

    const updated = (await auditEvents()).filter((e) => e.action === "role.updated").at(-1)!;
    const details = updated.details as { fields: string[] };
    expect([...details.fields].sort()).toEqual(["department", "employmentType", "location", "publicDescription", "takesApplications"]);
    expect(JSON.stringify(updated.details)).not.toContain("Worship and Arts");
    expect(JSON.stringify(updated.details)).not.toContain("Main campus");
  });

  it("stores blank fields as null and leaves them off the job row", async () => {
    const { hm, role } = await setup();
    await updateRolePublic(hm, role.id, { ...PUBLIC, department: "Worship", location: "Main", employmentType: "contract" });
    const cleared = await updateRolePublic(hm, role.id, { ...PUBLIC, department: "   ", location: "", employmentType: "" });
    expect(cleared.ok).toBe(true);
    const [row] = await listJobs();
    expect(row).toMatchObject({ department: null, location: null, employmentType: null });
  });

  it("refuses an 81 character department and a type that is not in the list", async () => {
    const { hm, role } = await setup();
    const long = await updateRolePublic(hm, role.id, { ...PUBLIC, department: "x".repeat(81) });
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.error.fields?.department).toBe("Keep it under 80 characters.");
    const bad = await updateRolePublic(hm, role.id, { ...PUBLIC, employmentType: "volunteer" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.fields?.employmentType).toBeTruthy();
    expect((await updateRolePublic(hm, role.id, { ...PUBLIC, department: "x".repeat(80) })).ok).toBe(true);
  });

  it("collapses line breaks in a listing field and treats missing values as null", () => {
    const parsed = rolePublicSchema.parse({ ...PUBLIC, department: "Kids\n and   Youth" });
    expect(parsed).toMatchObject({ department: "Kids and Youth" });
    expect(parsed.location).toBeUndefined();
  });

  it("keeps saved listing fields when a caller leaves them out", async () => {
    const { hm, role } = await setup();
    await updateRolePublic(hm, role.id, { ...PUBLIC, department: "Worship", location: "Main", employmentType: "contract" });
    expect((await updateRolePublic(hm, role.id, { publicDescription: "New words.", takesApplications: true })).ok).toBe(true);
    const [row] = await listJobs();
    expect(row).toMatchObject({ department: "Worship", location: "Main", employmentType: "contract", publicDescription: "New words." });
  });

  it("refuses control and direction-override characters in a listing field", async () => {
    const { hm, role } = await setup();
    const result = await updateRolePublic(hm, role.id, { ...PUBLIC, department: "Music\u202Egnidnes" });
    expect(result.ok).toBe(false);
  });

  it("refuses an interviewer and changes nothing", async () => {
    const { role } = await setup();
    const interviewer = actorFor(await addUser({ email: "ines.interviewer@example.org", name: "Ines", appRole: "interviewer" }));
    const refused = await updateRolePublic(interviewer, role.id, { ...PUBLIC, department: "Sneaky" });
    expect(refused.ok).toBe(false);
    const [row] = await listJobs();
    expect(row?.department ?? null).toBeNull();
  });

  it("returns markup in a field as plain text for the pages to escape, never as a tag", async () => {
    const { hm, role } = await setup();
    await updateRolePublic(hm, role.id, { ...PUBLIC, department: "<img src=x onerror=alert(1)>", location: "<script>alert(1)</script>" });
    const job = await getJob(role.id);
    expect(job?.department).toBe("<img src=x onerror=alert(1)>");
    expect(job?.location).toBe("<script>alert(1)</script>");
  });
});
