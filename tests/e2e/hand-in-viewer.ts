// The hand-in spec's steps in the viewer.

import { expect, type BrowserContext, type Page } from "@playwright/test";
import { a11y, noHorizontalScroll, reviewShot } from "./hand-in-setup";

/** Story 21.7: receipts and PDFs open over the page, with their buttons and keys, and sending back from there. */
export async function checkViewer({ books, small, pocket, desk }: { books: Page; small: Page; pocket: BrowserContext; desk: BrowserContext }) {
  // Story 21.7: everything opens over the page. Nothing in Finance opens a new tab.
  const handInUrl = books.url();
  await expect(books.locator("a[target=_blank]")).toHaveCount(0);

  // The spreadsheet and CSV stay downloads.
  for (const [name, type] of [["Spreadsheet", "spreadsheetml"], ["CSV", "text/csv"]] as const) {
    const href = await books.getByRole("link", { name, exact: true }).getAttribute("href");
    const got = await books.request.get(href!);
    expect(got.status()).toBe(200);
    expect(got.headers()["content-type"]).toContain(type);
    expect((await got.body()).length).toBeGreaterThan(100);
  }

  const asked: string[] = [];
  books.on("request", (r) => {
    if (r.resourceType() === "fetch" && r.url().includes("/receipts/finance/files/")) asked.push(new URL(r.url()).pathname);
  });
  const viewer = books.getByTestId("receipt-viewer");
  const title = viewer.locator("header h2");
  const rows = books.getByTestId("finance-receipt");
  const names = await rows.locator("button > span > span:first-child").allTextContents();
  expect([...names].sort()).toEqual(["Corner Hardware", "Maple Diner", "Paper Lane"]);
  const at = (name: string) => `${name} · ${names.indexOf(name) + 1} of 3`;

  // A short window, so that there is somewhere to be scrolled to.
  await books.setViewportSize({ width: 1280, height: 420 });
  await books.mouse.wheel(0, 250);
  await expect.poll(() => books.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  const pressed = rows.nth(1).locator("button").first();
  await pressed.scrollIntoViewIfNeeded();
  const scrolled = await books.evaluate(() => window.scrollY);

  // Close, Escape and the back gesture each leave the page where it was, with focus on what was pressed.
  for (const leave of [
    () => viewer.getByRole("button", { name: "Close" }).click(),
    () => books.keyboard.press("Escape"),
    () => books.goBack(),
  ]) {
    // Pressed by the row's edge, not on its words.
    await pressed.press("Enter");
    await expect(title).toHaveText(`${names[1]} · 2 of 3`);
    await leave();
    await expect(viewer).toHaveCount(0);
    await expect(books).toHaveURL(handInUrl);
    await expect(pressed).toBeFocused();
    expect(await books.evaluate(() => window.scrollY)).toBe(scrolled);
  }
  await books.setViewportSize({ width: 1280, height: 900 });

  // Previous and Next, by button and arrow keys; the ends do not wrap.
  await rows.nth(0).click({ position: { x: 4, y: 4 } });
  await expect(title).toHaveText(`${names[0]} · 1 of 3`);
  await books.keyboard.press("ArrowLeft");
  await expect(title).toHaveText(`${names[0]} · 1 of 3`);
  await expect(viewer.getByRole("button", { name: "Previous receipt" })).toHaveAttribute("aria-disabled", "true");
  await viewer.getByRole("button", { name: "Next receipt" }).click();
  await expect(title).toHaveText(`${names[1]} · 2 of 3`);
  await books.keyboard.press("ArrowRight");
  await books.keyboard.press("ArrowRight");
  await expect(title).toHaveText(`${names[2]} · 3 of 3`);
  await expect(viewer.getByRole("button", { name: "Next receipt" })).toHaveAttribute("aria-disabled", "true");
  await books.keyboard.press("ArrowLeft");
  await expect(title).toHaveText(`${names[1]} · 2 of 3`);
  await books.keyboard.press("Escape");

  // A photo beside what was entered, and zoomed.
  asked.length = 0;
  await books.getByRole("button", { name: "Paper Lane, picture 1" }).click();
  await expect(title).toHaveText(at("Paper Lane"));
  const photo = viewer.getByRole("img", { name: "Paper Lane, picture 1" });
  await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.naturalWidth).catch(() => 0)).toBeGreaterThan(0);
  const details = viewer.getByTestId("viewer-details");
  for (const text of ["Paper Lane", "$42.10", "5120 Office supplies", "Church card"]) await expect(details).toContainText(text);
  await a11y(books);
  await reviewShot(books, "photo-laptop");
  await viewer.getByRole("button", { name: "Zoom in: Paper Lane, picture 1" }).click();
  const zoomed = books.getByRole("dialog", { name: "Receipt, zoomed" });
  await expect(zoomed).toBeVisible();
  // Escape closes the zoom only.
  await books.keyboard.press("Escape");
  await expect(zoomed).toBeHidden();
  await expect(viewer).toBeVisible();
  // Closing asks for no file again.
  await books.waitForLoadState("networkidle");
  const askedAgain: string[] = [];
  const noteFile = (r: { url(): string }) => void (new URL(r.url()).pathname.startsWith("/receipts/files/") && askedAgain.push(r.url()));
  books.on("request", noteFile);
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toHaveCount(0);
  await books.waitForTimeout(400);
  expect(askedAgain).toEqual([]);
  books.off("request", noteFile);

  // A receipt with several files shows them all in order: the PDF drawn on the page, the HEIC offered to download.
  await books.getByRole("button", { name: "Corner Hardware, PDF 1" }).click();
  await expect(viewer.getByRole("img", { name: "PDF page 1" })).toBeVisible();
  await expect(viewer.getByText("This file can’t be shown here.")).toBeVisible();
  await expect(viewer.getByRole("link", { name: "Download it" })).toHaveAttribute("download", "");
  const drawn = (await viewer.getByRole("img", { name: "PDF page 1" }).boundingBox())!;
  expect((await viewer.getByRole("link", { name: "Download it" }).boundingBox())!.y).toBeGreaterThan(drawn.y);
  await a11y(books);
  await reviewShot(books, "pdf-laptop");
  await books.keyboard.press("Escape");

  // Only what is shown and the next receipt are asked for.
  asked.length = 0;
  await rows.nth(0).click({ position: { x: 4, y: 4 } });
  await expect(title).toHaveText(`${names[0]} · 1 of 3`);
  await books.waitForLoadState("networkidle");
  // One file each that can be shown (the HEIC is never asked for), so two and not the third receipt's.
  expect(asked.length).toBe(2);
  await books.keyboard.press("Escape");

  // Open PDF, on the hand-in: the same viewer, with Download beside it.
  const openPdf = books.getByRole("button", { name: "Open PDF", exact: true });
  await openPdf.click();
  await expect(viewer.getByRole("img", { name: "PDF page 1" })).toBeVisible({ timeout: 30_000 });
  const download = viewer.getByRole("link", { name: "Download", exact: true });
  const got = await books.request.get((await download.getAttribute("href"))!);
  expect(got.headers()["content-type"]).toContain("application/pdf");
  const [saved] = await Promise.all([books.waitForEvent("download"), download.click()]);
  expect(saved.suggestedFilename()).toMatch(/\.pdf$/);
  await books.goBack();
  await expect(viewer).toHaveCount(0);
  await expect(books).toHaveURL(handInUrl);
  await expect(openPdf).toBeFocused();
  // And on the list.
  await books.goto("/receipts/finance");
  await books.getByRole("button", { name: "Open PDF: Morgan Handley" }).click();
  await expect(viewer.getByRole("img", { name: "PDF page 1" })).toBeVisible({ timeout: 30_000 });
  await books.keyboard.press("Escape");
  await expect(books).toHaveURL(/\/receipts\/finance$/);

  // On a phone the picture comes first and the details sit under it.
  await small.goto(handInUrl);
  await small.getByRole("button", { name: "Paper Lane, picture 1" }).click();
  const onPhone = small.getByTestId("receipt-viewer");
  const smallPhoto = onPhone.getByRole("img", { name: "Paper Lane, picture 1" });
  await expect.poll(() => smallPhoto.evaluate((i: HTMLImageElement) => i.naturalWidth).catch(() => 0)).toBeGreaterThan(0);
  expect((await onPhone.getByTestId("viewer-details").boundingBox())!.y).toBeGreaterThan((await smallPhoto.boundingBox())!.y);
  expect(await noHorizontalScroll(small)).toBe(true);
  await a11y(small);
  await reviewShot(small, "photo-phone");
  await onPhone.getByRole("button", { name: /^Send back/ }).click();
  await small.getByTestId("send-back").getByLabel("What needs fixing?").fill("Which room were the pens for?");
  await reviewShot(small, "send-back-phone");
  await small.getByTestId("send-back").getByRole("button", { name: "Cancel" }).click();
  await expect(onPhone).toBeVisible();
  await small.goBack();
  await expect(onPhone).toHaveCount(0);
  await expect(small).toHaveURL(handInUrl);
  await small.getByRole("button", { name: "Corner Hardware, PDF 1" }).click();
  await expect(onPhone.getByRole("img", { name: "PDF page 1" })).toBeVisible();
  await reviewShot(small, "pdf-phone");
  // No new tab was opened (one would still be open).
  expect(pocket.pages()).toEqual([small]);
  await pocket.close();

  // Send back from the viewer, which goes on to the next receipt.
  await books.goto(handInUrl);
  await rows.nth(0).click({ position: { x: 4, y: 4 } });
  await viewer.getByRole("button", { name: `Send back: ${names[0]}` }).click();
  const note = books.getByTestId("send-back");
  await note.getByLabel("What needs fixing?").fill("Which event was this for?");
  // The arrow keys belong to the note while writing it.
  await books.keyboard.press("ArrowLeft");
  await expect(title).toHaveText(`${names[0]} · 1 of 3`);
  await reviewShot(books, "send-back-laptop");
  await note.getByRole("button", { name: "Send it back" }).click();
  await expect(title).toHaveText(`${names[1]} · 1 of 2`);
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toHaveCount(0);
  await expect(books).toHaveURL(handInUrl);
  await expect(rows).toHaveCount(2);
  await expect(books.locator("#receipts-heading")).toBeFocused();
  expect(desk.pages()).toEqual([books]);
  await books.getByRole("button", { name: /^Send back: the trip on/ }).first().click();
  const dialog = books.getByTestId("send-back");
  await dialog.getByLabel("What needs fixing?").fill("Which camp was this?");
  await dialog.getByRole("button", { name: "Send it back" }).click();
  await expect(books.getByTestId("finance-trip")).toHaveCount(1);
  await books.getByRole("button", { name: "Mark paid back: Morgan Handley" }).click();
  await expect(books.getByRole("button", { name: "Undo: Morgan Handley" })).toBeVisible();
  await books.goto("/receipts/finance?view=done");
  await expect(books.getByTestId("finance-row")).toContainText("by Taylor Ledger");
  await desk.close();
}
