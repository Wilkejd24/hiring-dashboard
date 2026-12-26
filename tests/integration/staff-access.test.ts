// Story 19.1: the Staff role signs in and sees nothing of hiring. This file
// reads app/, components/ and data/ from disk, so a new page, route or server action fails
// here until someone decides whether Staff may reach it.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isValidElement, type ReactNode } from "react";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AccessRefusedError } from "@/data/access";
import { Refused } from "@/components/display/refused";
import { ROLE_PERMISSIONS } from "@/data/identity/permissions";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, ownerDb, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { snapshot } from "./staff-access-snapshot";
import { ACTIONS } from "./staff-access-actions";
import { missing, real, setRecords, staffId, type Ids } from "./staff-access-ids";
import { PAGES } from "./staff-access-pages";
import { ROUTES, type RouteDecision } from "./staff-access-routes";

const request = vi.hoisted(() => ({ cookie: "", kept: [] as unknown[][] }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: (...cookie: unknown[]) => void request.kept.push(cookie) }),
}));
// The church fonts are build-time only; the preview page imports them.
vi.mock("next/font/local", () => ({ default: () => ({ className: "", variable: "", style: {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const root = path.resolve(__dirname, "../..");
const files = (dir: string) =>
  readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" }).map((f) => `${dir}/${f.split(path.sep).join("/")}`);

/** Text that only hiring data holds. */
const SECRETS = ["Zebedee Quillfeather", "zebedee.q@example.org", "Night Shift Sexton"];

beforeAll(async () => {
  await resetDatabase();
  const admin = actorFor(await addUser({ email: "admin@example.org", appRole: "admin", name: "Ada Admin" }));
  const staff = await addUser({ email: "sam@example.org", appRole: "staff", name: "Sam Staff" });
  const staffId = staff.id;
  const role = await openRole(admin, SECRETS[2]);
  const applicationId = await addCandidateOk(admin, role.id, { name: SECRETS[0], email: SECRETS[1] });
  const { uploadDocument } = await import("@/data/access/documents");
  const uploaded = await uploadDocument(admin, applicationId, { name: "resume.txt", bytes: new TextEncoder().encode("Sexton since 1999.") });
  if (!uploaded.ok) throw new Error(uploaded.error.message);
  const documentId = uploaded.data.documentId;
  const person = await ownerDb().execute(sql`SELECT person_id FROM application WHERE id = ${applicationId}`);
  const real = { ...missing, roleId: role.id, applicationId, personId: String(person.rows[0].person_id), id: admin.userId };
  setRecords({ real, staffId, documentId });
  request.cookie = await signIn("sam@example.org");
});

const staffEvents = async () => (await auditEvents()).filter((e) => e.actorUserId === staffId);

// Pages -------------------------------------------------------------------

/** Walks a rendered (not yet mounted) element tree. */
function contains(node: ReactNode, type: unknown): boolean {
  if (Array.isArray(node)) return node.some((child) => contains(child, type));
  if (!isValidElement<{ children?: ReactNode }>(node)) return false;
  return node.type === type || contains(node.props.children, type);
}

async function renderPage(file: string, ids: Ids) {
  const page = (await import(path.join(root, file))) as { default: (props: unknown) => Promise<ReactNode> };
  try {
    const tree = await page.default({ params: Promise.resolve(ids), searchParams: Promise.resolve({ q: "Zebedee" }) });
    return { tree, redirect: null as string | null };
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    if (!digest.startsWith("NEXT_REDIRECT")) throw error;
    return { tree: null, redirect: digest.split(";")[2] };
  }
}

describe("staff role", () => {
  it("holds nothing by itself: every module is off until it is turned on (story 19.22)", () => {
    expect(ROLE_PERMISSIONS.staff).toEqual([]);
  });
});

describe("pages, as Staff", () => {
  it("every page has a decision", () => {
    const found = files("app").filter((f) => /\/page\.tsx?$/.test(f));
    expect(found.sort()).toEqual(Object.keys(PAGES).sort());
  });

  for (const [file, decision] of Object.entries(PAGES)) {
    if (decision === "public") continue;
    it(file, async () => {
      for (const ids of [real, missing]) {
        if (decision === "closed") {
          await expect(renderPage(file, ids)).rejects.toMatchObject({ digest: expect.stringContaining("404") });
          continue;
        }
        const { tree, redirect } = await renderPage(file, ids);
        const shown = JSON.stringify(tree ?? "");
        for (const secret of SECRETS) expect(shown).not.toContain(secret);
        if (decision === "refused") {
          expect(redirect).toBeNull();
          expect(contains(tree, Refused)).toBe(true);
        } else if (decision === "home" || decision === "own") {
          expect(redirect).toBeNull();
          expect(shown).not.toMatch(/hiring|candidate|interview/i);
        } else {
          // Old addresses carry the query along.
          expect(redirect?.split("?")[0]).toBe(decision.redirect.endsWith("/") ? decision.redirect + ids.id : decision.redirect);
        }
      }
      // Only signing in was ever allowed.
      expect((await staffEvents()).filter((e) => e.outcome === "allowed" && !e.action.startsWith("sign_in"))).toEqual([]);
    });
  }

  it("every old address sends on to a page listed as refused", () => {
    for (const decision of Object.values(PAGES)) {
      if (typeof decision !== "object") continue;
      const target = decision.redirect.replace(/\/$/, "/[id]");
      const match = Object.entries(PAGES).find(([file]) => file.replace("app/(staff)", "").replace("/(list)", "").replace("/(index)", "").replace("/page.tsx", "") === target);
      expect(match?.[1], target).toBe("refused");
    }
  });
});

// Routes ------------------------------------------------------------------

async function callRoute(file: string, decision: Exclude<RouteDecision, string>, ids: Ids) {
  const route = (await import(path.join(root, file))) as Record<string, (r: Request, c: unknown) => Promise<Response>>;
  const headers: Record<string, string> = {
    cookie: request.cookie,
    origin: TEST_BASE_URL,
    "sec-fetch-site": "same-origin",
  };
  if (decision.body) headers["content-type"] = "application/json";
  const req = new Request(`${TEST_BASE_URL}/x`, {
    method: decision.method,
    headers,
    body: decision.body ? JSON.stringify(decision.body) : undefined,
  });
  const response = await route[decision.method](req, { params: Promise.resolve(ids) });
  return { status: response.status, location: response.headers.get("location"), text: await response.text() };
}

describe("routes, as Staff", () => {
  it("every route has a decision", () => {
    const found = files("app").filter((f) => /\/route\.tsx?$/.test(f));
    expect(found.sort()).toEqual(Object.keys(ROUTES).sort());
  });

  it("a page or route listed as public or worker-only reads no staff session", () => {
    for (const [file, decision] of [...Object.entries(PAGES), ...Object.entries(ROUTES)]) {
      // Sign-in reads the session only to send someone already signed in on their way.
      if ((decision !== "public" && decision !== "worker") || file === "app/sign-in/page.tsx") continue;
      expect(readFileSync(path.join(root, file), "utf8"), file).not.toMatch(/StaffSession|staffSessionFrom/);
    }
  });

  for (const [file, decision] of Object.entries(ROUTES)) {
    if (typeof decision === "string") continue;
    it(file, async () => {
      const before = await snapshot();
      const answers = [await callRoute(file, decision, real), await callRoute(file, decision, missing)];
      for (const answer of answers) {
        expect(answer.status).toBe(decision.status);
        if (decision.location) expect(answer.location).toContain(decision.location);
        for (const secret of SECRETS) expect(answer.text).not.toContain(secret);
      }
      // The same words either way: a refusal must not say whether the record exists.
      expect(answers[0].text).toBe(answers[1].text);
      // The boards writer answers in its own shape, with a 200.
      if (decision.numbers) expect(Object.values(JSON.parse(answers[0].text)).every((n) => typeof n === "number")).toBe(true);
      else if (decision.status === 200) expect(JSON.parse(answers[0].text)).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect(await snapshot()).toEqual(before);
    });
  }
});

// Server actions ----------------------------------------------------------

describe("server actions, as Staff", () => {
  const found = [...files("app"), ...files("components"), ...files("data")].filter((f) => /\.tsx?$/.test(f) && /^\s*["']use server["']/m.test(readFileSync(path.join(root, f), "utf8")));

  it("every server action file has a decision", () => {
    expect(found.sort()).toEqual(Object.keys(ACTIONS).sort());
  });

  it("light or dark: signed out is sent to sign in; Staff keep a known choice in their own browser only", async () => {
    const { setAppearanceAction } = await import("@/app/(staff)/appearance-action");
    const cookie = request.cookie;
    request.kept.length = 0;
    try {
      request.cookie = "";
      await expect(setAppearanceAction("dark")).rejects.toMatchObject({ digest: expect.stringContaining("/sign-in") });
      expect(request.kept).toEqual([]);
    } finally {
      request.cookie = cookie;
    }
    const before = await snapshot();
    await setAppearanceAction("dark");
    await setAppearanceAction("anything else");
    expect(request.kept.map(([name, value]) => [name, value])).toEqual([["appearance", "dark"], ["appearance", "device"]]);
    expect(await snapshot()).toEqual(before);
  });

  for (const [file, decision] of Object.entries(ACTIONS)) {
    if (typeof decision === "string") continue;
    it(file, async () => {
      const exported = (await import(path.join(root, file))) as Record<string, (...args: unknown[]) => Promise<unknown>>;
      expect(Object.keys(exported).sort()).toEqual(Object.keys(decision).sort());
      const problems: string[] = [];
      for (const [name, args] of Object.entries(decision)) {
        const before = await snapshot();
        const events = (await staffEvents()).length;
        let outcome: unknown;
        try {
          outcome = await exported[name](...args());
        } catch (error) {
          // A thrown refusal is a refusal; so is nothing else.
          outcome = error instanceof AccessRefusedError ? "refused" : `threw ${String(error)}`;
        }
        const added = (await staffEvents()).slice(events);
        const said = JSON.stringify(outcome ?? null);
        // The gate, not a form check, turned it down: it is in the access log as refused.
        if (!added.some((e) => e.outcome === "refused")) problems.push(`${name}: no refusal recorded (${said})`);
        if (added.some((e) => e.outcome === "allowed")) problems.push(`${name}: recorded as allowed`);
        if (/"ok":true/.test(said) || said.startsWith('"threw')) problems.push(`${name}: ${said}`);
        if (SECRETS.some((secret) => said.includes(secret))) problems.push(`${name}: returned hiring data`);
        if (JSON.stringify(await snapshot()) !== JSON.stringify(before)) problems.push(`${name}: changed the database`);
      }
      expect(problems).toEqual([]);
    });
  }
});
