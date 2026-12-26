import { describe, expect, it } from "vitest";
import { emailError, emailSchema, isValidEmail, normalizeEmail, optionalEmailSchema } from "@/data/core/email";
import { formatPhone, formatPhoneInput, normalizePhone, optionalPhoneSchema, phoneDigits, phoneError, phoneSchema, PHONE_ERROR } from "@/data/core/phone";

describe("phone", () => {
  it("formats as the user types", () => {
    expect(formatPhoneInput("")).toBe("");
    expect(formatPhoneInput("5")).toBe("(5");
    expect(formatPhoneInput("555")).toBe("(555");
    expect(formatPhoneInput("5551")).toBe("(555) 1");
    expect(formatPhoneInput("5551234")).toBe("(555) 123-4");
    expect(formatPhoneInput("5551234567")).toBe("(555) 123-4567");
    expect(formatPhoneInput("(555) 123-4567 99")).toBe("(555) 123-4567");
  });

  it("accepts pasted forms", () => {
    for (const raw of ["+1 555.123.4567", "5551234567", "(555) 123-4567", "1-555-123-4567", "+15551234567", " 555 123 4567 "]) {
      expect(normalizePhone(raw), raw).toBe("+15551234567");
      expect(formatPhoneInput(raw), raw).toBe("(555) 123-4567");
    }
  });

  it("keeps a typed leading 1 as an area-code digit until it is clearly a country code", () => {
    expect(formatPhoneInput("1")).toBe("(1");
    expect(formatPhoneInput("+1")).toBe("");
  });

  it("requires exactly 10 digits", () => {
    for (const raw of ["", "555", "555123456", "55512345678", "+44 20 7946 0958", "abc"]) expect(normalizePhone(raw), raw).toBeNull();
    expect(phoneDigits("555-123-4567")).toBe("5551234567");
  });

  it("shows stored numbers as (555) 123-4567 and leaves unparsed text alone", () => {
    expect(formatPhone("+15551234567")).toBe("(555) 123-4567");
    expect(formatPhone("555.123.4567")).toBe("(555) 123-4567");
    expect(formatPhone("call after 5")).toBe("call after 5");
    expect(formatPhone(null)).toBe("");
  });

  it("reports the inline error; blank is fine unless required", () => {
    expect(phoneError("")).toBeNull();
    expect(phoneError("", true)).toBe(PHONE_ERROR);
    expect(phoneError("123")).toBe("Enter a 10-digit phone number");
    expect(phoneError("(555) 123-4567", true)).toBeNull();
  });

  it("validates on the server and stores E.164", () => {
    expect(phoneSchema.parse("(555) 123-4567")).toBe("+15551234567");
    expect(phoneSchema.safeParse("").success).toBe(false);
    expect(phoneSchema.safeParse(undefined).success).toBe(false);
    expect(optionalPhoneSchema.parse("  ")).toBeNull();
    expect(optionalPhoneSchema.parse(undefined)).toBeNull();
    expect(optionalPhoneSchema.parse("555 123 4567")).toBe("+15551234567");
    const bad = optionalPhoneSchema.safeParse("12345");
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0].message).toBe(PHONE_ERROR);
  });
});

describe("email", () => {
  it("trims and lowercases", () => {
    expect(normalizeEmail("  Ada@Example.COM ")).toBe("ada@example.com");
    expect(emailSchema.parse("  Ada@Example.COM ")).toBe("ada@example.com");
  });

  it("needs a dot in the domain", () => {
    expect(isValidEmail("a@b")).toBe(false);
    expect(isValidEmail("a@b.co")).toBe(true);
    expect(isValidEmail("a b@c.co")).toBe(false);
    expect(isValidEmail("a@.co")).toBe(false);
    expect(isValidEmail("a@b..co")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });

  it("reports the inline error; blank is fine unless required", () => {
    expect(emailError("")).toBeNull();
    expect(emailError("", true)).toBe("Enter a valid email address");
    expect(emailError("nope")).toBe("Enter a valid email address");
    expect(emailError("a@b.co")).toBeNull();
  });

  it("validates on the server", () => {
    expect(emailSchema.safeParse("a@b").success).toBe(false);
    expect(emailSchema.safeParse(5).success).toBe(false);
    expect(optionalEmailSchema.parse("  ")).toBeNull();
    expect(optionalEmailSchema.parse("A@B.co")).toBe("a@b.co");
    expect(optionalEmailSchema.safeParse("a@b").success).toBe(false);
  });
});
