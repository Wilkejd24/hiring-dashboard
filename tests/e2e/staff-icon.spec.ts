import { expect, test, type Page } from "@playwright/test";

/** Story 19.20: the portal's own icon on staff pages; the church's symbol everywhere else. */
const links = (page: Page) => page.locator('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]').evaluateAll((all) => all.map((l) => new URL((l as HTMLLinkElement).href).pathname).sort());

test("the sign-in page has the portal's icon and name, job pages the church's symbol", async ({ page, request }) => {
  await page.goto("/sign-in");
  const staff = await links(page);
  expect(staff).toEqual(["/staff-app/apple-touch-icon.png", "/staff-app/icon-32.png", "/staff-app/icon.svg", "/staff-app/manifest.webmanifest"]);
  for (const path of staff) expect((await request.get(path)).status(), path).toBe(200);
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", "CCC Staff");
  // Story 19.21: from its icon it opens as its own app. Both names: older iPhones know only Apple's.
  for (const name of ["mobile-web-app-capable", "apple-mobile-web-app-capable"]) await expect(page.locator(`meta[name="${name}"]`)).toHaveAttribute("content", "yes");

  await page.goto("/jobs");
  expect(await links(page)).toEqual(["/apple-touch-icon.png", "/favicon.ico", "/icon.svg"]);
  await expect(page.locator('meta[name$="mobile-web-app-capable"]')).toHaveCount(0);
});
