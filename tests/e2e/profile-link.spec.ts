// A role's candidate profile: saved in role setup, shown in the preview, and opened from the public job page.

import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";
import { signInToRoles as signIn } from "./sign-in-by-link";

const EMAIL = "profile.manager@example.org";
const FILE = "https://files.example.org/profile-v1.pdf";

test("a role's candidate profile link: saved, previewed, and forwarded while the role is listed", async ({ browser }) => {
  test.setTimeout(120_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), "Petra Profile", EMAIL],
  );
  const hm = await (await browser.newContext()).newPage();
  await signIn(hm, EMAIL);
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).first().click();
  const dialog = hm.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill("Profile Link Director");
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1]!;

  await hm.goto(`/roles/${roleId}/setup?step=2`);
  const card = hm.getByTestId("online-applications");
  await card.getByLabel("Take applications online").check();
  await card.getByLabel("Public description").fill("Lead Sunday worship.");
  const file = card.getByLabel("Candidate profile file (optional)");
  await expect(card.getByTestId("profile-permanent-link")).toContainText(`/jobs/${roleId}/profile`);

  // Only a full https link is taken.
  await file.fill("http://files.example.org/profile.pdf");
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(card.getByText("Paste the file's full web link, starting with https://.")).toBeVisible();
  await file.fill(FILE);
  await expectNoSeriousA11yIssues(hm);
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm).toHaveURL(/step=3$/);
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  await expect(file).toHaveValue(FILE);

  // A draft's address leads nowhere yet, so the preview shows the words and no link.
  const visitor = await (await browser.newContext()).newPage();
  expect((await visitor.request.get(`/jobs/${roleId}/profile`, { maxRedirects: 0 })).status()).toBe(404);
  await hm.goto(`/roles/${roleId}/preview`);
  await expect(hm.getByText("Read the full candidate profile (works once the role is listed)")).toBeVisible();
  await expect(hm.getByTestId("job-profile-link")).toHaveCount(0);

  await hm.goto(`/roles/${roleId}/setup`);
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");

  await visitor.goto(`/jobs/${roleId}`);
  await expect(visitor.getByTestId("job-profile-link")).toHaveAttribute("href", `/jobs/${roleId}/profile`);
  expect(await visitor.content()).not.toContain("files.example.org");
  await expectNoSeriousA11yIssues(visitor);
  const forwarded = await visitor.request.get(`/jobs/${roleId}/profile`, { maxRedirects: 0 });
  expect(forwarded.status()).toBe(302);
  expect(forwarded.headers().location).toBe(FILE);
  await pool.end();
});
