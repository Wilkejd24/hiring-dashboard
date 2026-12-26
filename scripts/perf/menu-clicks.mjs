// Times what someone sees between a click in the menu and the page being there.

import { median } from "./settings.mjs";
import { pagesFor } from "./pages.mjs";

/**
 * What someone sees between a click and the page: when a loading screen comes and goes, when the server's answer is
 * all in, and when the page is there (its address, its heading and nothing still loading). Milliseconds from the click,
 * the median of five browsers. Each goes round the pages twice.
 */
export async function menuClicks(seed, open, settle) {
  const names = ["Roles", "Role", "Candidate", "Home", "Communications", "Calendar", "Requests", "Receipts", "Check receipt", "Receipts", "Mileage", "Spending", "Home", "Today", "Settings", "Home"];
  const pages = { Roles: "/roles", ...Object.fromEntries(pagesFor(seed).map((p) => [p.name, p.path])) };
  const steps = names.filter((n) => pages[n]).map((n) => ({ name: n, path: pages[n] }));
  const runs = [];
  for (let run = 0; run < 5; run++) {
    const visit = await open();
    await visit.page.addInitScript(() => {
      window.__click = (path) => {
        const found = (window.__marks = {});
        performance.clearResourceTimings();
        const start = performance.now();
        const look = () => {
          if (window.__marks !== found) return;
          const at = Math.round(performance.now() - start);
          const busy = document.querySelector('main [aria-busy="true"]')?.getClientRects().length;
          if (busy) found.loadingOn ??= at;
          else if (found.loadingOn !== undefined) found.loadingOff ??= at;
          const there = location.pathname === path && !busy && document.querySelector("main h1");
          if (there) found.shown ??= at;
          // Everything: no stand-in left anywhere in the page, and on Home the list under the tiles.
          if (there && !document.querySelector("main .animate-pulse") && (path !== "/" || document.querySelector('[data-testid="home-needs-you"]'))) {
            found.complete = at;
            const ends = performance.getEntriesByType("resource").filter((e) => e.name.includes("_rsc") && new URL(e.name).pathname === path && e.responseEnd > 0).map((e) => e.responseEnd - start);
            if (ends.length) found.answered = Math.round(Math.max(...ends));
            return;
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      };
    });
    await visit.page.goto("/");
    await settle(visit.page);
    const marks = [];
    for (const round of ["first", "again"]) {
      for (const [i, step] of steps.entries()) {
        const link = visit.page.locator(`a[href="${step.path}"]:visible`).first();
        if ((await link.count()) === 0) {
          // Not on screen from here (a phone would have it behind a tab): go there, and time the next one.
          await visit.page.goto(step.path);
          await settle(visit.page);
          continue;
        }
        await visit.page.evaluate((path) => window.__click(path), step.path);
        await link.click();
        await visit.page.waitForFunction(() => window.__marks.complete !== undefined, null, { timeout: 10_000 }).catch(() => {});
        marks.push({ key: `${round} ${i} ${step.name}`, ...(await visit.page.evaluate(() => window.__marks)) });
        await settle(visit.page);
      }
    }
    runs.push(marks);
    await visit.context.close();
  }
  return Object.fromEntries(
    runs[0].map(({ key }) => {
      const same = runs.map((r) => r.find((m) => m.key === key)).filter(Boolean);
      const of = (field) => (same.some((m) => m[field] === undefined) ? undefined : median(same.map((m) => m[field])));
      return [key, { loadingOn: of("loadingOn"), loadingOff: of("loadingOff"), answered: of("answered"), shown: of("shown"), complete: of("complete") }];
    }),
  );
}
