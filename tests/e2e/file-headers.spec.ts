import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_BASE_URL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * What the built app really sends with a private file, on each route that serves one: the app's own header rules and
 * the route's together. Made-up people and files.
 */

const OWNER = "kit.headers.e2e@example.org";
const FINANCE = "lee.headers.e2e@example.org";

const sent = async (address: string) =>
  (await readFile(E2E_EMAIL_FILE, "utf8").catch(() => ""))
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { to: string; text: string })
    .filter((m) => m.to === address);

async function signedIn(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  const before = (await sent(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect.poll(async () => (await sent(email)).length).toBeGreaterThan(before);
  await page.goto((await sent(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0]);
  await expect(page).toHaveURL(/\/(roles)?$/);
  return page;
}

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const FILES = [
  { kind: "picture", name: "made-up.png", mimeType: "image/png", buffer: png, policy: "sandbox; default-src 'none'; frame-ancestors 'self'" },
  { kind: "PDF", name: "made-up.pdf", mimeType: "application/pdf", buffer: pdf, policy: "frame-ancestors 'self'" },
];
const headers = { origin: E2E_BASE_URL };

async function expectPolicy(page: Page, address: string, policy: string, status = 200) {
  const response = await page.request.get(address);
  expect(response.status(), address).toBe(status);
  expect(response.headers()["content-security-policy"], address).toBe(policy);
  expect(response.headers()["x-frame-options"], address).toBe("SAMEORIGIN");
  expect(response.headers()["x-content-type-options"], address).toBe("nosniff");
  return response.headers();
}

test("served files send their own content policy", async ({ browser }) => {
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  for (const [email, name, finance] of [
    [OWNER, "Kit Sample", false],
    [FINANCE, "Lee Sample", true],
  ] as const) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, receipts_level, finance_access, communications_level) VALUES ($1, $2, $3, true, 'staff', true, 'own', $4, 'view') ON CONFLICT (email) DO UPDATE SET active = true`, [uuidv7(), name, email, finance]);
  }
  const owner = await signedIn(browser, OWNER);
  const ownerId = (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [OWNER])).rows[0]!.id;

  const receipts: { id: string; policy: string; mimeType: string }[] = [];
  for (const file of FILES) {
    const id = uuidv7();
    const added = await owner.request.post("/receipts/upload", { headers, multipart: { owner: ownerId, receiptId: uuidv7(), fileId: id, last: "1", original: { name: file.name, mimeType: file.mimeType, buffer: file.buffer } } });
    expect(added.status(), await added.text()).toBe(200);
    receipts.push({ id, policy: file.policy, mimeType: file.mimeType });

    const attached = await owner.request.post("/communications/requests/upload", { headers, multipart: { spot: "extra", file: { name: file.name, mimeType: file.mimeType, buffer: file.buffer } } });
    expect(attached.status(), await attached.text()).toBe(200);
    const served = await expectPolicy(owner, `/communications/requests/files/${(await attached.json()).data.id}`, file.policy);
    expect(served["content-disposition"]).toContain("inline");
  }
  for (const r of receipts) {
    const served = await expectPolicy(owner, `/receipts/files/${r.id}`, r.policy);
    expect(served["content-type"]).toBe(r.mimeType);
    expect(served["content-disposition"]).toContain("inline");
  }

  // Finance reads what a deactivated person had not handed in.
  await pool.query(`UPDATE "user" SET active = false WHERE id = $1`, [ownerId]);
  const finance = await signedIn(browser, FINANCE);
  for (const r of receipts) {
    const served = await expectPolicy(finance, `/receipts/finance/files/${r.id}`, r.policy);
    expect(served["content-disposition"]).toContain("inline");
  }
  for (const route of ["/receipts/files", "/receipts/finance/files", "/communications/requests/files"]) {
    await expectPolicy(finance, `${route}/${uuidv7()}`, "frame-ancestors 'self'", 404);
  }
  await pool.end();
});
