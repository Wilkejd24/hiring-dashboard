import { describe, expect, it } from "vitest";
import { openDetails, parseNewHireDetails, sealDetails } from "@/data/hiring/new-hire-details-seal";

const SECRET = "test-secret-test-secret-test-secret-0123";
const A = "0193a000-0000-7000-8000-000000000001";
const B = "0193a000-0000-7000-8000-000000000002";
const input = {
  preferredName: "Sam",
  address: { line1: "1 Test Lane", line2: "", city: "Testville", region: "TS", postalCode: "00000" },
  emergency: { name: "Pat Example", relationship: "Friend", phone: "555 010 0000" },
};

describe("new hire details seal (AD-E8-4)", () => {
  it("round-trips and keeps no plaintext in the sealed bytes", async () => {
    const parsed = parseNewHireDetails(input);
    if (!parsed.ok) throw new Error("expected valid");
    const sealed = await sealDetails(parsed.details, A, SECRET);
    expect(Buffer.from(sealed).toString("latin1")).not.toContain("Testville");
    expect(await openDetails(sealed, A, SECRET)).toEqual(parsed.details);
  });

  it("uses a fresh IV per write", async () => {
    const parsed = parseNewHireDetails(input);
    if (!parsed.ok) throw new Error("expected valid");
    const one = await sealDetails(parsed.details, A, SECRET);
    const two = await sealDetails(parsed.details, A, SECRET);
    expect(Buffer.from(one).equals(Buffer.from(two))).toBe(false);
  });

  it("refuses another onboarding, another key, and altered bytes", async () => {
    const parsed = parseNewHireDetails(input);
    if (!parsed.ok) throw new Error("expected valid");
    const sealed = await sealDetails(parsed.details, A, SECRET);
    expect(await openDetails(sealed, B, SECRET)).toBeNull();
    expect(await openDetails(sealed, A, "another-secret-another-secret-0123456")).toBeNull();
    const tampered = sealed.slice();
    tampered[tampered.length - 1] ^= 1;
    expect(await openDetails(tampered, A, SECRET)).toBeNull();
    expect(await openDetails(new Uint8Array(4), A, SECRET)).toBeNull();
  });

  it("fails closed without a secret", async () => {
    const parsed = parseNewHireDetails(input);
    if (!parsed.ok) throw new Error("expected valid");
    await expect(sealDetails(parsed.details, A, "short")).rejects.toThrow("FILE_LINK_SECRET");
  });

  it("E08-REQ-43: drops extra fields and names the missing ones", () => {
    const withExtra = parseNewHireDetails({ ...input, ssn: "000-00-0000", emergency: { ...input.emergency, bank: "x" } });
    expect(withExtra.ok).toBe(true);
    expect(JSON.stringify(withExtra)).not.toContain("000-00-0000");
    expect(JSON.stringify(withExtra)).not.toContain("bank");
    const bad = parseNewHireDetails({ ...input, address: { ...input.address, city: "" }, emergency: { ...input.emergency, phone: "12" } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(["address.city", "emergency.phone"]);
  });
});
