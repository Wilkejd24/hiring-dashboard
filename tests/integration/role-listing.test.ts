import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getJob, listJobs } from "@/data/access/public";
import { getRole, updateRolePublic } from "@/data/access/roles";
import { churchDate } from "@/data/core/church-date";
import { listedRolesTx } from "@/data/hiring/public-roles";
import { applyByPassed, employmentTypeLabel, EMPLOYMENT_TYPES, formatApplyBy, formatPay, isListed, LISTING_FIELD_MAX_LENGTH } from "@/data/hiring/model";
import { getDb } from "@/data/platform/db";
import { rolePublicSchema } from "@/data/hiring/role-input";
import { setHumanCheckForTests } from "@/data/platform/captcha";
import { actorFor, addUser, auditEvents, openRole, ownerDb, resetDatabase } from "./helpers";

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

const DAY = 24 * 3_600_000;
const inDays = (n: number) => churchDate(new Date(Date.now() + n * DAY));

describe("E13-REQ-20..24 apply-by date and pay", () => {
  beforeEach(async () => {
    await resetDatabase();
    setHumanCheckForTests(async () => "skipped");
  });

  async function setup() {
    const hm = actorFor(await addUser({ email: "petra.manager@example.org", name: "Petra Manager" }));
    const role = await openRole(hm, "Worship Leader");
    return { hm, role };
  }

  it("formats pay and the apply-by date", () => {
    expect(formatPay({ min: 18, max: 22, unit: "hour" })).toBe("$18–$22 an hour");
    expect(formatPay({ min: 52000, max: null, unit: "year" })).toBe("$52,000 a year");
    expect(formatPay({ min: 18.5, max: null, unit: "hour" })).toBe("$18.50 an hour");
    expect(formatPay({ min: 1200, max: 1500.5, unit: "month" })).toBe("$1,200–$1,500.50 a month");
    expect(formatPay({ min: 900, max: 900, unit: "week" })).toBe("$900 a week");
    expect(formatPay({ min: null, max: null, unit: null })).toBeNull();
    expect(formatApplyBy("2027-01-15")).toBe("Apply by Jan 15, 2027");
    expect(formatApplyBy(null)).toBeNull();
    expect(formatApplyBy("not a date")).toBeNull();
  });

  it("saves pay and an apply-by date, shows both on the job, and the audit names applyBy and pay only", async () => {
    const { hm, role } = await setup();
    const applyBy = inDays(10);
    const saved = await updateRolePublic(hm, role.id, { ...PUBLIC, applyBy, payMin: "$18", payMax: "22.00", payUnit: "hour" });
    expect(saved.ok).toBe(true);
    expect(await getJob(role.id)).toMatchObject({ applyBy, payMin: 18, payMax: 22, payUnit: "hour" });
    const [row] = await listJobs();
    expect(row).toMatchObject({ applyBy });
    const updated = (await auditEvents()).filter((e) => e.action === "role.updated").at(-1)!;
    expect(([...(updated.details as { fields: string[] }).fields]).sort()).toEqual(["applyBy", "pay", "publicDescription", "takesApplications"]);
    expect(JSON.stringify(updated.details)).not.toContain(applyBy);

    // Saving the same values again records nothing.
    const before = (await auditEvents()).length;
    expect((await updateRolePublic(hm, role.id, { ...PUBLIC, applyBy, payMin: "18", payMax: "22", payUnit: "hour" })).ok).toBe(true);
    expect((await auditEvents()).length).toBe(before);
    // Changing only the pay is one event naming `pay`.
    expect((await updateRolePublic(hm, role.id, { ...PUBLIC, applyBy, payMin: "19", payMax: "22", payUnit: "hour" })).ok).toBe(true);
    const last = (await auditEvents()).filter((e) => e.action === "role.updated").at(-1)!;
    expect((last.details as { fields: string[] }).fields).toEqual(["pay"]);
  });

  it("refuses bad pay and dates with the message on the field, and saves nothing", async () => {
    const { hm, role } = await setup();
    const fieldsOf = async (input: Record<string, unknown>) => {
      const r = await updateRolePublic(hm, role.id, { ...PUBLIC, ...input });
      expect(r.ok).toBe(false);
      return r.ok ? {} : (r.error.fields ?? {});
    };
    expect(await fieldsOf({ payMin: "0", payUnit: "hour" })).toMatchObject({ payMin: "Enter an amount above $0." });
    expect(await fieldsOf({ payMin: "abc", payUnit: "hour" })).toMatchObject({ payMin: "Enter an amount above $0." });
    expect(await fieldsOf({ payMin: "20", payMax: "10", payUnit: "hour" })).toMatchObject({ payMax: "The top of the range can't be below the bottom." });
    expect(await fieldsOf({ payMax: "10", payUnit: "hour" })).toMatchObject({ payMin: "Enter an amount above $0." });
    expect(await fieldsOf({ payMin: "20" })).toMatchObject({ payUnit: "Choose per hour, week, month or year." });
    expect(await fieldsOf({ payMin: "20", payUnit: "fortnight" })).toMatchObject({ payUnit: "Choose per hour, week, month or year." });
    expect(await fieldsOf({ applyBy: inDays(-2) })).toMatchObject({ applyBy: "Choose today or a later date." });
    expect(await fieldsOf({ applyBy: "2027-02-30" })).toMatchObject({ applyBy: "Choose today or a later date." });
    expect(await fieldsOf({ payMin: "100000000", payUnit: "year" })).toMatchObject({ payMin: "Enter an amount above $0." });
    expect((await getRole(hm, role.id))?.role).toMatchObject({ applyBy: null, payMin: null, payUnit: null });
  });

  it("keeps saved values when a caller leaves the fields out, and clears them when sent blank", async () => {
    const { hm, role } = await setup();
    await updateRolePublic(hm, role.id, { ...PUBLIC, applyBy: inDays(5), payMin: "18", payUnit: "hour" });
    await updateRolePublic(hm, role.id, { publicDescription: "New words.", takesApplications: true });
    expect(await getJob(role.id)).toMatchObject({ applyBy: inDays(5), payMin: 18, payMax: null, payUnit: "hour" });
    await updateRolePublic(hm, role.id, { ...PUBLIC, applyBy: "", payMin: "", payMax: "", payUnit: "" });
    expect(await getJob(role.id)).toMatchObject({ applyBy: null, payMin: null, payMax: null, payUnit: null });
  });

  it("lets an unrelated save through on a role whose apply-by date has passed, but not a changed past date", async () => {
    const { hm, role } = await setup();
    await updateRolePublic(hm, role.id, { ...PUBLIC });
    await ownerDb().execute(sql`update role set apply_by = ${inDays(-3)}::date where id = ${role.id}`);
    expect((await updateRolePublic(hm, role.id, { ...PUBLIC, location: "Main campus", applyBy: inDays(-3) })).ok).toBe(true);
    expect((await updateRolePublic(hm, role.id, { ...PUBLIC, applyBy: inDays(-2) })).ok).toBe(false);
    expect((await updateRolePublic(hm, role.id, { ...PUBLIC, applyBy: inDays(0) })).ok).toBe(true);
  });

  it("lists a role through the end of its apply-by day (church time) and not after, in the model and the query alike", async () => {
    const { hm, role } = await setup();
    await updateRolePublic(hm, role.id, { ...PUBLIC });
    const noon = new Date("2027-01-15T18:00:00Z");
    for (const [applyBy, listed] of [
      ["2027-01-15", true],
      ["2027-01-16", true],
      ["2027-01-14", false],
    ] as const) {
      await ownerDb().execute(sql`update role set apply_by = ${applyBy}::date where id = ${role.id}`);
      const inQuery = (await getDb().transaction((tx) => listedRolesTx(tx, noon))).length === 1;
      expect(inQuery).toBe(listed);
      expect(isListed({ status: "open", takesApplications: true, applyBy }, churchDate(noon))).toBe(listed);
      expect(applyByPassed({ status: "open", takesApplications: true, applyBy }, churchDate(noon))).toBe(!listed);
    }
    // Just after midnight in Chicago on the 16th, the 15th has passed; 11:30 pm on the 15th it has not.
    expect(churchDate(new Date("2027-01-16T05:59:00Z"))).toBe("2027-01-15");
    expect(churchDate(new Date("2027-01-16T06:01:00Z"))).toBe("2027-01-16");
    expect(isListed({ status: "open", takesApplications: true, applyBy: null }, "2099-01-01")).toBe(true);
    expect(isListed({ status: "on_hold", takesApplications: true, applyBy: null }, "2027-01-01")).toBe(false);
  });

  it("drops a passed role from the list and its page while it stays Open", async () => {
    const { hm, role } = await setup();
    await updateRolePublic(hm, role.id, { ...PUBLIC });
    await ownerDb().execute(sql`update role set apply_by = ${inDays(-1)}::date where id = ${role.id}`);
    expect(await listJobs()).toEqual([]);
    expect(await getJob(role.id)).toBeNull();
    expect((await getRole(hm, role.id))?.role).toMatchObject({ status: "open", applyBy: inDays(-1) });
  });

  it("has the database refuse pay that breaks the rules", async () => {
    const { role } = await setup();
    const run = (set: string) => ownerDb().execute(sql.raw(`update role set ${set} where id = '${role.id}'`));
    await expect(run("pay_min = 20, pay_max = 10, pay_unit = 'hour'")).rejects.toThrow();
    await expect(run("pay_max = 10, pay_unit = 'hour'")).rejects.toThrow();
    await expect(run("pay_min = 0, pay_unit = 'hour'")).rejects.toThrow();
    await expect(run("pay_min = 10")).rejects.toThrow();
    await expect(run("pay_unit = 'hour'")).rejects.toThrow();
    await expect(run("pay_min = 10, pay_unit = 'decade'")).rejects.toThrow();
    await run("pay_min = 10, pay_max = 12.5, pay_unit = 'week'");
  });
});
