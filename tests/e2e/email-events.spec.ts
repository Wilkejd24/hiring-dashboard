import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_BASE_URL, E2E_DATABASE_URL, E2E_EMAIL_FILE, E2E_EMAIL_WEBHOOK_SECRET } from "../../playwright.config";
import { openTab } from "./profile-tabs";

/** Story 9.5 (E09-REQ-18..21): a bounce shows on the profile's message and in Needs you; an unsigned event is refused. */

const HM_EMAIL = "bea.bounce.e2e@example.org";
const CANDIDATE = "Bo Bounce";

type Captured = { to: string; text: string };

async function emailsTo(address: string): Promise<Captured[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Captured).filter((m) => m.to === address);
  } catch {
    return [];
  }
}

async function signIn(page: Page, email: string) {
  const before = (await emailsTo(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

/** Posts an event signed the way the email service signs it. */
async function postEvent(type: string, emailId: string, signed = true): Promise<number> {
  const body = JSON.stringify({ type, created_at: new Date(Date.now() - 1000).toISOString(), data: { email_id: emailId } });
  const id = `msg_${uuidv7()}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(E2E_EMAIL_WEBHOOK_SECRET.slice("whsec_".length), "base64");
  const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  const headers: Record<string, string> = signed ? { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` } : {};
  const response = await fetch(`${E2E_BASE_URL}/internal/email-events`, { method: "POST", body, headers });
  return response.status;
}

test("a bounced message shows on the profile and in Needs you; an unsigned event changes nothing", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, 'Bea Bounce Manager', $2, true, 'hiring_manager', true)
       ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), HM_EMAIL],
    );
    const hm = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await signIn(hm, HM_EMAIL);
    await hm.goto("/roles");
    await hm.getByRole("button", { name: "+ New role" }).click();
    const dialog = hm.getByTestId("new-role-dialog");
    const title = `Bounce role ${Date.now()}`;
    await dialog.getByLabel("Title").fill(title);
    await dialog.getByRole("button", { name: "Create draft" }).click();
    await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
    const roleId = hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1];
    await hm.getByRole("button", { name: "Role menu" }).click();
    await hm.getByRole("menuitem", { name: "Open role…" }).click();
    await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
    await hm.goto(`/roles/${roleId}`);
    await hm.getByRole("button", { name: "+ Add candidate" }).first().click();
    const add = hm.getByTestId("add-candidate-dialog");
    await add.getByLabel("Name").fill(CANDIDATE);
    await add.getByLabel("Email address").fill("bo.bounce.e2e@example.org");
    await add.getByRole("button", { name: "Add candidate" }).click();
    await expect(hm.getByRole("heading", { name: CANDIDATE, level: 1 })).toBeVisible();
    const profileUrl = hm.url();

    // A message the dashboard already sent (the service's id for it is stored with the message).
    const emailId = `em_e2e_${uuidv7()}`;
    await pool.query(
      `INSERT INTO message (id, application_id, kind, to_email, subject, body, status, provider_id, idempotency_key, sent_at, created_at, updated_at)
       SELECT $1::uuid, a.id, 'update', 'bo.bounce.e2e@example.org', 'Hello Bo', 'Hi Bo', 'sent', $2, $1::text, now(), now(), now()
       FROM application a WHERE a.id = $3::uuid`,
      [uuidv7(), emailId, profileUrl.split("/").at(-1)],
    );

    // E09-REQ-18: unsigned, 401, nothing changes.
    expect(await postEvent("email.bounced", emailId, false)).toBe(401);
    await hm.goto(`${profileUrl}?tab=activity`);
    await expect(hm.getByTestId("message")).toHaveCount(1);
    await expect(hm.getByTestId("message-delivery")).toHaveCount(0);

    // E09-REQ-19, 20: delivered, then a bounce on a later message.
    expect(await postEvent("email.delivered", emailId)).toBe(200);
    await hm.reload();
    await openTab(hm, "Activity");
    await expect(hm.getByTestId("message-delivery")).toHaveText("Delivered");
    const bouncedId = `em_e2e_${uuidv7()}`;
    await pool.query(
      `INSERT INTO message (id, application_id, kind, to_email, subject, body, status, provider_id, idempotency_key, sent_at, created_at, updated_at)
       SELECT $1::uuid, a.id, 'update', 'bo.bounce.e2e@example.org', 'Hello again', 'Hi Bo', 'sent', $2, $1::text, now() + interval '1 second', now(), now()
       FROM application a WHERE a.id = $3::uuid`,
      [uuidv7(), bouncedId, profileUrl.split("/").at(-1)],
    );
    expect(await postEvent("email.bounced", bouncedId)).toBe(200);
    await hm.reload();
    await openTab(hm, "Activity");
    const bounced = hm.getByTestId("message").filter({ hasText: "Hello again" });
    await expect(bounced.getByTestId("message-delivery")).toHaveText("⚠ Bounced: check the address");

    // E09-REQ-21: Needs you says so.
    await hm.goto("/");
    const row = hm.getByTestId("needs-you-group").filter({ hasText: title }).getByTestId("needs-you-row").filter({ hasText: CANDIDATE });
    await expect(row.getByTestId("needs-you-chip").filter({ hasText: "Message bounced" })).toBeVisible();
    // Phone: no sideways scroll.
    expect(await hm.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally {
    await pool.end();
  }
});
