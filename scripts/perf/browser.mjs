// What a browser fetches and shows: each page fresh and clicked to, Home on screen, and hovering its links.

import { gzipSync } from "node:zlib";
import { require, BASE, sleep, median } from "./settings.mjs";
import { counter, reset } from "./proxy.mjs";
import { pagesFor } from "./pages.mjs";
import { menuClicks } from "./menu-clicks.mjs";

export async function browse(seed, result) {
  const { chromium } = require("playwright");
  // PERF_CHROMIUM: a browser already on the machine, when Playwright's own version is not.
  const browser = await chromium.launch({ executablePath: process.env.PERF_CHROMIUM || undefined });
  const [name, value] = seed.cookie.split(/=(.*)/s);
  const open = async () => {
    const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 } });
    await context.addCookies([{ name, value, url: BASE }]);
    const page = await context.newPage();
    const seen = [];
    page.on("request", (request) => seen.push(request));
    return { context, page, seen };
  };
  const settle = async (page) => {
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => console.log(`never idle: ${new URL(page.url()).pathname}`));
    await sleep(500);
  };
  /** Gzipped size of the script and style these requests brought back. */
  const sizes = async (requests) => {
    const total = { script: 0, style: 0 };
    for (const request of requests) {
      const kind = request.resourceType();
      if (kind !== "script" && kind !== "stylesheet") continue;
      const body = await (await request.response())?.body().catch(() => null);
      if (body) total[kind === "script" ? "script" : "style"] += gzipSync(body).length;
    }
    return { scriptKB: Math.round(total.script / 1024), styleKB: Math.round(total.style / 1024) };
  };

  for (const page_ of pagesFor(seed)) {
    const entry = result.pages[page_.name];
    if (!entry) continue;
    const fresh = await open();
    reset();
    await fresh.page.goto(page_.path);
    await settle(fresh.page);
    entry.browserFresh = { ...(await sizes(fresh.seen)), requests: fresh.seen.length, statements: counter.statements };
    await fresh.context.close();

    const click = await open();
    await click.page.goto(page_.from);
    await settle(click.page);
    const before = click.seen.length;
    const link = click.page.locator(`a[href="${page_.path}"]:visible`).first();
    if ((await link.count()) === 0) {
      entry.clicked = null;
      await click.context.close();
      continue;
    }
    reset();
    await link.click();
    await click.page.waitForURL((url) => url.pathname === page_.path);
    await settle(click.page);
    const after = click.seen.slice(before);
    const asked = after.filter((r) => r.headers().rsc === "1");
    const prefetches = asked.filter((r) => r.headers()["next-router-prefetch"]);
    const navigation = asked.find((r) => !r.headers()["next-router-prefetch"] && new URL(r.url()).pathname === page_.path);
    entry.browserClick = { requests: after.length, prefetches: prefetches.length, statements: counter.statements, ...(await sizes(after)) };
    if (navigation) {
      const headers = await navigation.allHeaders();
      delete headers.cookie;
      entry.clickRequest = { url: navigation.url(), headers: Object.fromEntries(Object.entries(headers).filter(([k]) => !k.startsWith(":"))) };
    }
    await click.context.close();
  }

  // When each part of Home is on screen, and how far things move after they are drawn (layout shift; 0 is none).
  result.homeOnScreen = {};
  for (const [screen, viewport] of Object.entries({ desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844 } })) {
    const runs = [];
    for (let i = 0; i < 5; i++) {
      const visit = await open();
      await visit.page.setViewportSize(viewport);
      await visit.page.addInitScript(() => {
        const marks = { greeting: '[data-testid="today-greeting"]', buttons: '[data-testid="home-buttons"]', needsYou: '[data-testid="home-needs-you"]', receipts: '[data-testid="home-spending"]', links: '[data-testid="home-guides"]' };
        const seen = (window.__seen = {});
        window.__shift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__shift += entry.value;
        }).observe({ type: "layout-shift", buffered: true });
        const look = () => {
          for (const [name, selector] of Object.entries(marks)) {
            if (!(name in seen) && document.querySelector(selector)?.getClientRects().length) seen[name] = performance.now();
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      await visit.page.goto("/");
      await settle(visit.page);
      runs.push(await visit.page.evaluate(() => ({ ...window.__seen, shift: window.__shift })));
      await visit.context.close();
    }
    const names = Object.keys(runs[0]);
    result.homeOnScreen[screen] = Object.fromEntries(names.map((n) => [n, n === "shift" ? Math.max(...runs.map((r) => r.shift)).toFixed(3) : median(runs.map((r) => r[n]))]));
  }

  result.menuClicks = await menuClicks(seed, open, settle);

  // Session checks sent by one browser over five full page loads.
  const visitor = await open();
  for (const to of ["/", "/today", "/", "/receipts", "/"]) {
    await visitor.page.goto(to);
    await settle(visitor.page);
  }
  result.sessionChecksInFiveLoads = visitor.seen.filter((r) => r.url().endsWith("/api/auth/get-session")).length;
  await visitor.context.close();

  // What pointing at every link of Home costs.
  const home = await open();
  await home.page.goto("/");
  await settle(home.page);
  const hrefs = await home.page.locator('a[href^="/"]:visible').evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute("href")))]);
  const before = home.seen.length;
  reset();
  for (const href of hrefs) {
    await home.page.locator(`a[href="${href}"]:visible`).first().hover({ force: true });
    await sleep(350);
  }
  await settle(home.page);
  const after = home.seen.slice(before);
  const prefetch = after.find((r) => r.headers()["next-router-prefetch"]);
  if (prefetch) {
    const headers = await prefetch.allHeaders();
    delete headers.cookie;
    result.prefetchRequest = { url: prefetch.url(), headers: Object.fromEntries(Object.entries(headers).filter(([k]) => !k.startsWith(":"))) };
  }
  result.hoverHome = {
    links: hrefs.length,
    requests: after.length,
    prefetches: after.filter((r) => r.headers()["next-router-prefetch"]).length,
    statements: counter.statements,
  };
  await home.context.close();
  await browser.close();
}
