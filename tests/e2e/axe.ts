import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/**
 * Epic 11 shared helper: runs axe with the WCAG 2.1 A and AA rule tags and
 * fails on any violation of impact `serious` or `critical`, printing each
 * rule id, its help text and the element targets.
 */
export async function expectNoSeriousA11yIssues(page: Page, options: { include?: string[]; exclude?: string[] } = {}) {
  // Story 19.12: with no loading screen between, a scan can land in the one frame of a page change where the old
  // title is gone and the new one not yet in. Wait for the change to end; a page with no title still fails here.
  await expect(page).toHaveTitle(/\S/);
  let builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);
  for (const selector of options.include ?? []) builder = builder.include(selector);
  for (const selector of options.exclude ?? []) builder = builder.exclude(selector);
  const { violations } = await builder.analyze();
  const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const report = serious.map((v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(" ")).join("\n  ")}`).join("\n");
  expect(serious, report).toEqual([]);
}
