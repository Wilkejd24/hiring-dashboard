// Story 19.7: the one table of settings. What each access level is listed is what its pages allow. Every person is
// made up.
import path from "node:path";
import { existsSync } from "node:fs";
import { isValidElement, type ReactNode } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Refused } from "@/app/(staff)/refused";
import { SettingsIndex } from "@/app/(staff)/settings/settings-index";
import { currentSetting, matchesSetting, SETTINGS, settingsFor, settingsGroupOf } from "@/app/(staff)/settings/list";
import { isActive, sectionOf } from "@/app/(staff)/nav-items";
import { setCommunicationsAccess, setFinanceAccess } from "@/src/access/users";
import { readSettingValues } from "@/src/access/settings-values";
import { actorFor, addUser, auditEvents, resetDatabase, signIn } from "./helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("next/font/local", () => ({ default: () => ({ className: "", variable: "", style: {} }) }));

const ALL = SETTINGS.map((s) => s.href);
const only = (...groups: string[]) => SETTINGS.filter((s) => groups.includes(s.group)).map((s) => s.href);

/** Each access level and every setting it may open. */
const LEVELS: [string, string[]][] = [
  ["admin@example.org", ALL],
  ["hm@example.org", only("hiring", "onboarding")],
  ["interviewer@example.org", []],
  ["staff@example.org", []],
  // Moving from the old app is for admins alone.
  ["finance@example.org", only("receipts").filter((href) => href !== "/settings/receipts/move")],
  // The Planning Center key is for admins alone.
  ["comms@example.org", only("communications").filter((href) => href !== "/settings/communications/planning-center")],
];

beforeAll(async () => {
  await resetDatabase();
  const admin = actorFor(await addUser({ email: "admin@example.org", appRole: "admin", name: "Ada Admin" }));
  await addUser({ email: "hm@example.org", appRole: "hiring_manager", name: "Hal Manager" });
  await addUser({ email: "interviewer@example.org", appRole: "interviewer", name: "Ivy Viewer" });
  await addUser({ email: "staff@example.org", appRole: "staff", name: "Sam Staff" });
  const finance = await addUser({ email: "finance@example.org", appRole: "staff", name: "Fay Ledger" });
  const comms = await addUser({ email: "comms@example.org", appRole: "staff", name: "Cam Notice" });
  await setFinanceAccess(admin, finance.id, true);
  await setCommunicationsAccess(admin, comms.id, true);
});

async function element(file: string): Promise<ReactNode> {
  const page = (await import(path.resolve(__dirname, "../..", file))) as { default: (props: unknown) => Promise<ReactNode> };
  try {
    return await page.default({ params: Promise.resolve({ id: "0193e0a0-0000-7000-8000-0000000000a4" }), searchParams: Promise.resolve({}) });
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return `redirect:${digest.split(";")[2]}`;
    throw error;
  }
}

function find(node: ReactNode, type: unknown): { props: Record<string, unknown> } | null {
  if (Array.isArray(node)) return node.map((n) => find(n, type)).find(Boolean) ?? null;
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  return node.type === type ? (node as never) : find(node.props.children, type);
}

const fileOf = (href: string) => {
  const folder = `app/(staff)${href}`;
  return [`${folder}/page.tsx`, `${folder}/(list)/page.tsx`].find((f) => existsSync(f))!;
};

describe("the settings table", () => {
  it("has a page behind every row", () => {
    for (const s of SETTINGS) expect(fileOf(s.href), s.href).toBeDefined();
  });

  for (const [email, listed] of LEVELS) {
    it(`${email}: lists what its pages open, and nothing its pages refuse`, async () => {
      request.cookie = await signIn(email);
      const index = await element("app/(staff)/settings/(index)/page.tsx");
      if (listed.length === 0) expect(find(index, Refused)).not.toBeNull();
      else expect((find(index, SettingsIndex)!.props.settings as { href: string }[]).map((s) => s.href)).toEqual(listed);
      for (const href of ALL) expect(find(await element(fileOf(href)), Refused) !== null, href).toBe(!listed.includes(href));
    });
  }

  it("records the refusal of the page itself", async () => {
    request.cookie = await signIn("staff@example.org");
    await element("app/(staff)/settings/(index)/page.tsx");
    expect((await auditEvents()).filter((e) => e.action === "settings.viewed").at(-1)).toMatchObject({ outcome: "refused", recordType: "settings" });
  });

  it("sends the old addresses to the pages that took their place", async () => {
    request.cookie = await signIn("admin@example.org");
    const go = async (file: string, searchParams: Record<string, string>) => {
      const page = (await import(path.resolve(__dirname, "../..", file))) as { default: (props: unknown) => Promise<unknown> };
      const error = (await page.default({ searchParams: Promise.resolve(searchParams) }).catch((e: unknown) => e)) as { digest: string };
      return error.digest.split(";")[2];
    };
    const receipts = "app/(staff)/settings/receipts/page.tsx";
    expect(await go(receipts, {})).toBe("/settings/receipts/access");
    expect(await go(receipts, { section: "mileage" })).toBe("/settings/receipts/mileage");
    expect(await go(receipts, { section: "accounts", year: "2027" })).toBe("/settings/receipts/accounts?year=2027");
    expect(await go(receipts, { section: "open" })).toBe("/settings/receipts/access");
    expect(await go(receipts, { section: "constructor" })).toBe("/settings/receipts/access");
    expect(await go("app/(staff)/settings/communications/page.tsx", {})).toBe("/settings/communications/access");
  });

  it("says what is set now, only for rows the viewer may open", async () => {
    const admin = await readSettingValues("admin", SETTINGS);
    expect(admin["/settings/users"]).toEqual({ text: "6 people" });
    expect(admin["/settings/calendar"]).toEqual({ text: "Not connected", warn: true });
    expect(admin["/settings/receipts/access"]).toEqual({ text: "Nobody" });
    expect(admin["/settings/receipts/church"]).toEqual({ text: "Not set", warn: true });
    expect(admin["/settings/receipts/reports"]).toEqual({ text: "Not set", warn: true });
    expect(admin["/settings/communications/design-site"]).toEqual({ text: "Not set", warn: true });
    expect(admin["/settings/communications/planning-center"]).toEqual({ text: "Not connected" });
    for (const s of SETTINGS) expect(s.href in admin, s.href).toBe(s.value !== undefined);
    expect(Object.keys(await readSettingValues("hiring_manager", SETTINGS))).toEqual(settingsFor("hiring_manager").filter((s) => s.value).map((s) => s.href));
    expect(await readSettingValues("staff", SETTINGS)).toEqual({});
  });

  it("finds a setting by its name, line or other words", () => {
    const found = (q: string) => SETTINGS.filter((s) => matchesSetting(s, q)).map((s) => s.name);
    expect(found("MILES")).toEqual(["Mileage rate"]);
    expect(found("invite")).toEqual(["People"]);
    expect(found("budget")).toEqual(["Accounts"]);
    expect(found("website")).toContain("Job listings page");
    expect(found("passwords")).toEqual([]);
    expect(found("")).toHaveLength(SETTINGS.length);
  });

  it("puts each settings page in its module, and marks one menu entry", () => {
    expect(sectionOf("/settings")).toBe("settings");
    for (const s of SETTINGS) expect(sectionOf(s.href), s.href).toBe(s.group === "portal" ? "settings" : s.group);
    expect(settingsGroupOf("/settings/receipts")).toBe("receipts");
    expect(currentSetting(SETTINGS, "/settings/onboarding/abc")?.name).toBe("Checklists");
    expect(currentSetting(SETTINGS, "/settings/onboarding/good-to-know")?.name).toBe("Good to know");
    const item = (key: "settings" | "checklists" | "good-to-know" | "receipts-settings", also?: string[]) => ({ key, href: "", label: "", also });
    expect(isActive(item("receipts-settings"), "/settings/receipts/mileage")).toBe(true);
    expect(isActive(item("settings"), "/settings/receipts/mileage")).toBe(false);
    expect(isActive(item("settings", ["receipts"]), "/settings/receipts/mileage")).toBe(true);
    expect(isActive(item("checklists"), "/settings/onboarding/abc")).toBe(true);
    expect(isActive(item("checklists"), "/settings/onboarding/good-to-know")).toBe(false);
    expect(isActive(item("good-to-know"), "/settings/onboarding/good-to-know")).toBe(true);
  });
});
