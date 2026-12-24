// Speed measurements for the staff pages, against made-up data in a local database. Nothing here touches a deployed
// service. Run from the repository root:
//
//   node scripts/perf/measure.mjs --label now
//   node scripts/perf/measure.mjs --label dec22 --tree /path/to/a/worktree/of/22-December
//
// Needs a local Postgres with a superuser role (PERF_DATABASE_URL, default postgres://hd:hd@localhost:5432) and
// `npm ci` in the tree. It builds the Worker, runs it under `wrangler dev`, and reaches the database through a small
// proxy that adds a delay each way (standing in for the Worker to Neon hop) and counts the statements it carries.
// Times are local and compare one state of the code with another; they are not production's.
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";

const { values: args } = parseArgs({
  options: {
    label: { type: "string", default: "now" },
    tree: { type: "string", default: "." },
    delay: { type: "string", default: "1" },
    warm: { type: "string", default: "9" },
    cold: { type: "string", default: "7" },
    out: { type: "string" },
    "no-build": { type: "boolean", default: false },
  },
});
const here = path.dirname(fileURLToPath(import.meta.url));
const tree = path.resolve(args.tree);
const require = createRequire(path.join(tree, "package.json"));
const outDir = path.resolve(args.out ?? path.join(tree, ".data", "perf"));
mkdirSync(outDir, { recursive: true });

const SERVER_URL = process.env.PERF_DATABASE_URL ?? "postgres://hd:hd@localhost:5432";
const DATABASE = `hd_perf_${args.label}`;
const PROXY_PORT = 6543;
const PORT = 8799;
const INSPECTOR_PORT = 9339;
const BASE = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length ? Math.round(sorted[Math.floor(sorted.length / 2)]) : null;
};
const report = { label: args.label, delayMsEachWay: Number(args.delay), pages: {} };

// ---- database ----

async function prepareDatabase() {
  const { Client } = require("pg");
  const server = new Client({ connectionString: `${SERVER_URL}/postgres` });
  await server.connect();
  await server.query(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
  await server.query(`CREATE DATABASE ${DATABASE}`);
  await server.end();
  // The seed files are copied into another checkout. A tree from before the modules gets no modules.ts.
  const seedDir = path.join(tree, "scripts", "perf");
  if (seedDir !== here) {
    mkdirSync(seedDir, { recursive: true });
    const modules = existsSync(path.join(tree, "src", "access", "receipts-setup.ts")) ? ["modules.ts"] : [];
    for (const file of ["vitest.config.ts", "hiring.seed.ts", "entry.mjs", ...modules]) cpSync(path.join(here, file), path.join(seedDir, file));
  }
  const seedFile = path.join(outDir, `seed-${args.label}.json`);
  execFileSync("npx", ["vitest", "run", "--config", "scripts/perf/vitest.config.ts"], {
    cwd: tree,
    stdio: "inherit",
    env: { ...process.env, TEST_DATABASE_URL: `${SERVER_URL}/${DATABASE}`, PERF_OUT: seedFile },
  });
  return JSON.parse(readFileSync(seedFile, "utf8"));
}

// ---- delaying, counting proxy ----

const counter = { statements: 0, connections: 0, sql: [] };
const reset = () => Object.assign(counter, { statements: 0, connections: 0, sql: [] });

/** Counts Query and Execute messages from the client, keeping each statement's text. */
function watch() {
  let buffer = Buffer.alloc(0);
  let started = false;
  let parsed = "";
  return (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (!started) {
        if (buffer.length < 8) return;
        const length = buffer.readInt32BE(0);
        if (buffer.length < length) return;
        started = buffer.readInt32BE(4) === 196608; // not the SSL or cancel request
        buffer = buffer.subarray(length);
        continue;
      }
      if (buffer.length < 5) return;
      const length = buffer.readInt32BE(1) + 1;
      if (buffer.length < length) return;
      const type = String.fromCharCode(buffer[0]);
      const body = buffer.subarray(5, length);
      if (type === "P") {
        const from = body.indexOf(0) + 1;
        parsed = body.subarray(from, body.indexOf(0, from)).toString();
      } else if (type === "Q" || type === "E") {
        counter.statements += 1;
        counter.sql.push(type === "Q" ? body.subarray(0, -1).toString() : parsed);
      }
      buffer = buffer.subarray(length);
    }
  };
}

function startProxy() {
  const target = new URL(SERVER_URL);
  const delay = Number(args.delay);
  const later = (to, chunk) => setTimeout(() => !to.destroyed && to.write(chunk), delay);
  const server = net.createServer((client) => {
    counter.connections += 1;
    const upstream = net.connect(Number(target.port || 5432), target.hostname);
    // Without this, small packets wait on delayed acknowledgements and add 40 ms here and there.
    client.setNoDelay(true);
    upstream.setNoDelay(true);
    const see = watch();
    client.on("data", (chunk) => {
      see(chunk);
      later(upstream, chunk);
    });
    upstream.on("data", (chunk) => later(client, chunk));
    const close = () => setTimeout(() => (client.destroy(), upstream.destroy()), delay + 5);
    for (const socket of [client, upstream]) socket.on("error", close).on("close", close);
  });
  return new Promise((resolve) => server.listen(PROXY_PORT, "127.0.0.1", () => resolve(server)));
}

// ---- Worker ----

const VARS = {
  BETTER_AUTH_URL: BASE,
  // The seed signs in with these (tests/integration/setup-env.ts), so the session cookie works here.
  BETTER_AUTH_SECRET: "test-only-secret-0123456789abcdefghijklmnopqrstuvwxyz",
  FILE_LINK_SECRET: "test-only-file-link-secret-0123456789abcdefghijklmnop",
  EMAIL_FROM: "Hiring dashboard <test@example.org>",
};

const run = (command, argv, options = {}) =>
  execFileSync(command, argv, { cwd: tree, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, ...options });

function build() {
  if (args["no-build"] && existsSync(path.join(tree, ".open-next", "worker.js"))) return;
  if (existsSync(path.join(tree, "scripts", "copy-pdfjs.mjs"))) run("node", ["scripts/copy-pdfjs.mjs"]);
  run("npx", ["opennextjs-cloudflare", "build"]);
}

function bundle() {
  const dir = path.join(outDir, `bundle-${args.label}`);
  rmSync(dir, { recursive: true, force: true });
  const output = run("npx", ["wrangler", "deploy", "--dry-run", "--outdir", dir, "--metafile"]);
  const [, total, gzip] = output.match(/Total Upload: ([\d.]+) KiB \/ gzip: ([\d.]+) KiB/) ?? [];
  const meta = JSON.parse(readFileSync(path.join(dir, "bundle-meta.json"), "utf8"));
  // Bytes each input puts into the Worker, grouped: an npm package, or a folder of the app's own.
  const groups = {};
  for (const output_ of Object.values(meta.outputs)) {
    for (const [input, { bytesInOutput }] of Object.entries(output_.inputs ?? {})) {
      const name = input.match(/node_modules\/((?:@[^/]+\/)?[^/]+)(?!.*node_modules)/)?.[1] ?? input.split("/").slice(0, 3).join("/");
      groups[name] = (groups[name] ?? 0) + bytesInOutput;
    }
  }
  const largest = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([name, bytes]) => [name, Math.round(bytes / 1024)]);
  return { uploadKiB: Number(total), gzipKiB: Number(gzip), largestKiB: largest };
}

/** Process groups of the servers started here, stopped even when a step fails. */
const running = new Set();
process.on("exit", () => {
  for (const pid of running) {
    try {
      process.kill(-pid, "SIGTERM");
    } catch {}
  }
});

async function startWorker() {
  writeFileSync(path.join(tree, ".dev.vars"), Object.entries(VARS).map(([k, v]) => `${k}=${v}\n`).join(""));
  const url = new URL(SERVER_URL);
  const local = `postgres://hiring_app:hiring-app-test-only@127.0.0.1:${PROXY_PORT}/${DATABASE}`;
  const child = spawn("npx", ["wrangler", "dev", "scripts/perf/entry.mjs", "--port", String(PORT), "--inspector-port", String(INSPECTOR_PORT), "--persist-to", path.join(outDir, `state-${args.label}`)], {
    cwd: tree,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, CI: "1", CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: local, WRANGLER_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: local, PGHOST: url.hostname },
  });
  let log = "";
  const ready = new Promise((resolve, reject) => {
    const seen = (chunk) => {
      log += chunk;
      if (/Ready on/.test(log)) resolve();
    };
    child.stdout.on("data", seen);
    child.stderr.on("data", seen);
    child.on("exit", (code) => reject(new Error(`wrangler dev exited ${code}\n${log}`)));
    setTimeout(() => reject(new Error(`wrangler dev was not ready\n${log}`)), 90_000).unref();
  });
  running.add(child.pid);
  await ready;
  await sleep(300);
  return {
    log: () => log,
    stop: async () => {
      const gone = new Promise((r) => child.once("exit", r));
      process.kill(-child.pid, "SIGTERM");
      await gone;
      running.delete(child.pid);
      await sleep(400);
    },
  };
}

async function timed(url, headers) {
  const start = performance.now();
  const response = await fetch(url, { headers, redirect: "manual" });
  const first = performance.now() - start;
  const body = Buffer.from(await response.arrayBuffer());
  return { status: response.status, firstByteMs: first, ms: performance.now() - start, bytes: body.length };
}

/** Median of `warm` requests after two that are thrown away, with the statements of the last one. */
async function measureRequest(url, headers) {
  const samples = [];
  for (let i = 0; i < Number(args.warm) + 2; i++) {
    await sleep(60);
    reset();
    const sample = await timed(url, headers);
    await sleep(60);
    if (i >= 2) samples.push({ ...sample, statements: counter.statements, connections: counter.connections, sql: counter.sql });
  }
  // Computing, warm: one profile over several requests, so the sampling noise is shared out.
  const CPU_RUNS = 10;
  const { cpuMs } = await profile(async () => {
    for (let i = 0; i < CPU_RUNS; i++) await timed(url, headers);
    await sleep(100);
  });
  const last = samples.at(-1);
  const repeats = {};
  for (const sql of last.sql) repeats[sql] = (repeats[sql] ?? 0) + 1;
  return {
    status: last.status,
    statements: last.statements,
    connections: last.connections,
    firstByteMs: median(samples.map((s) => s.firstByteMs)),
    ms: median(samples.map((s) => s.ms)),
    kB: Math.round(last.bytes / 1024),
    cpuMs: Math.round(cpuMs / CPU_RUNS),
    distinct: Object.keys(repeats).length,
    repeated: Object.entries(repeats).filter(([, n]) => n > 2).sort((a, b) => b[1] - a[1]).map(([sql, n]) => [n, sql.slice(0, 140)]),
  };
}

/** When each part of a streamed page first arrives: median ms from the request. */
async function arrives(url, headers, markers) {
  const times = Object.fromEntries(Object.keys(markers).map((k) => [k, []]));
  for (let i = 0; i < Number(args.warm); i++) {
    const start = performance.now();
    const response = await fetch(url, { headers });
    let text = "";
    const decoder = new TextDecoder();
    const found = new Set();
    for await (const chunk of response.body) {
      text += decoder.decode(chunk, { stream: true });
      for (const [name, marker] of Object.entries(markers)) {
        if (!found.has(name) && text.includes(marker)) {
          found.add(name);
          times[name].push(performance.now() - start);
        }
      }
    }
  }
  return Object.fromEntries(Object.entries(times).map(([k, v]) => [k, median(v)]));
}

// ---- browser ----

function pagesFor(seed) {
  const role = `/roles/${seed.roleId}`;
  return [
    { name: "Home", path: "/", from: "/today" },
    { name: "Today", path: "/today", from: "/" },
    { name: "Role", path: role, from: "/roles" },
    { name: "Candidate", path: `${role}/applications/${seed.applicationId}`, from: role },
    { name: "Receipts", path: "/receipts", from: "/" },
    { name: "Spending", path: "/receipts/spending", from: "/receipts" },
    { name: "Communications", path: "/communications", from: "/" },
    { name: "Calendar", path: "/communications/calendar", from: "/communications" },
    { name: "Requests", path: "/communications/requests", from: "/communications" },
    { name: "Mileage", path: "/receipts/mileage", from: "/receipts" },
    ...(seed.receiptId ? [{ name: "Check receipt", path: `/receipts/check/${seed.receiptId}`, from: "/receipts" }] : []),
    { name: "Settings", path: "/settings", from: "/" },
  ];
}

async function browse(seed, result) {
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

/**
 * What someone sees between a click and the page: when a loading screen comes and goes, when the server's answer is
 * all in, and when the page is there (its address, its heading and nothing still loading). Milliseconds from the click,
 * the median of five browsers. Each goes round the pages twice.
 */
async function menuClicks(seed, open, settle) {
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

// ---- cold start ----

/** CPU milliseconds spent while `during` runs, by script, from the Worker's own profiler. */
async function profile(during) {
  const targets = await (await fetch(`http://127.0.0.1:${INSPECTOR_PORT}/json`)).json();
  // The proxy refuses a socket with no Origin.
  const socket = new WebSocket(targets[0].webSocketDebuggerUrl, { headers: { Origin: "http://localhost" } });
  await new Promise((resolve, reject) => ((socket.onopen = resolve), (socket.onerror = reject)));
  const waiting = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    waiting.get(message.id)?.(message.result);
  };
  let id = 0;
  const send = (method, params) => new Promise((resolve) => (waiting.set(++id, resolve), socket.send(JSON.stringify({ id, method, params }))));
  await send("Profiler.enable");
  await send("Profiler.setSamplingInterval", { interval: 200 });
  await send("Profiler.start");
  const answer = await during();
  const { profile: taken } = await send("Profiler.stop");
  socket.close();
  const nodes = new Map(taken.nodes.map((n) => [n.id, n]));
  let total = 0;
  const by = {};
  taken.samples.forEach((sample, i) => {
    const node = nodes.get(sample);
    if (node.callFrame.functionName === "(idle)") return;
    // Waiting is charged to whatever ran last; no one sample counts for more than a millisecond.
    const ms = Math.min(Math.max(taken.timeDeltas[i + 1] ?? 0, 0), 1000) / 1000;
    total += ms;
    const script = node.callFrame.url.split("/").pop() || node.callFrame.functionName;
    by[script] = (by[script] ?? 0) + ms;
  });
  return { answer, cpuMs: total, by };
}

async function cold(seed) {
  const paths = { "session check": "/api/auth/get-session", Home: "/", Receipts: "/receipts", Today: "/today" };
  const results = {};
  for (const [name, at] of Object.entries(paths)) {
    const firsts = [];
    const cpu = [];
    const warm = [];
    const warmCpu = [];
    let by = {};
    for (let i = 0; i < Number(args.cold); i++) {
      const worker = await startWorker();
      const headers = { cookie: seed.cookie };
      const first = await profile(() => timed(BASE + at, headers));
      if (first.answer.status !== 200) {
        await worker.stop();
        break;
      }
      firsts.push(first.answer.ms);
      cpu.push(first.cpuMs);
      by = first.by;
      await timed(BASE + at, headers);
      const again = await profile(() => timed(BASE + at, headers));
      warm.push(again.answer.ms);
      warmCpu.push(again.cpuMs);
      await worker.stop();
    }
    if (firsts.length) {
      results[name] = {
        firstMs: median(firsts),
        firstCpuMs: median(cpu),
        warmMs: median(warm),
        warmCpuMs: median(warmCpu),
        cpuByScript: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k, Math.round(v)]),
      };
    }
  }
  return results;
}

// ---- run ----

const seed = await prepareDatabase();
build();
report.bundle = bundle();
const assets = path.join(tree, ".open-next", "assets", "_next", "static");
report.staticFiles = readdirSync(assets, { recursive: true })
  .map((f) => path.join(assets, f))
  .filter((f) => statSync(f).isFile()).length;
const proxy = await startProxy();
try {
  let worker = await startWorker();
  for (const page of pagesFor(seed)) {
    const fresh = await measureRequest(BASE + page.path, { cookie: seed.cookie });
    if (fresh.status === 200) report.pages[page.name] = { fresh };
    else console.log(`NOT MEASURED ${page.name} ${page.path}: ${fresh.status}`);
  }
  report.pages["session check"] = { fresh: await measureRequest(`${BASE}/api/auth/get-session`, { cookie: seed.cookie }) };
  const menu = await measureRequest(`${BASE}/api/menu-counts`, { cookie: seed.cookie });
  // What the menu asks for as Home or Today loads: the page hands over its own number.
  const rest = await measureRequest(`${BASE}/api/menu-counts?have=today`, { cookie: seed.cookie });
  if (rest.status === 200) report.pages["menu read, page has Today"] = { fresh: rest };
  if (menu.status === 200) report.pages["menu read"] = { fresh: menu };
  await browse(seed, report);
  for (const entry of Object.values(report.pages)) {
    if (!entry.clickRequest) continue;
    entry.clicked = await measureRequest(entry.clickRequest.url, { ...entry.clickRequest.headers, cookie: seed.cookie });
    delete entry.clickRequest;
  }
  if (report.prefetchRequest) {
    report.prefetch = await measureRequest(report.prefetchRequest.url, { ...report.prefetchRequest.headers, cookie: seed.cookie });
    delete report.prefetchRequest;
  }
  report.homeArrives = await arrives(`${BASE}/`, { cookie: seed.cookie }, { layout: "</nav>", greeting: 'data-testid="today-greeting"', needsYou: 'data-testid="today-new"' });
  await worker.stop();
  report.cold = await cold(seed);
} finally {
  proxy.close();
  rmSync(path.join(tree, ".dev.vars"), { force: true });
}
const file = path.join(outDir, `${args.label}.json`);
writeFileSync(file, JSON.stringify(report, null, 2));
console.log(`\nWritten ${file}`);
for (const [name, p] of Object.entries(report.pages)) {
  console.log(
    name.padEnd(16),
    `fresh ${p.fresh.statements} stmts, ${p.fresh.connections} conns, ${p.fresh.ms} ms (CPU ${p.fresh.cpuMs})`,
    p.clicked ? `| clicked ${p.clicked.statements} stmts ${p.clicked.ms} ms (CPU ${p.clicked.cpuMs})` : "",
    p.browserFresh ? `| script ${p.browserFresh.scriptKB} kB, style ${p.browserFresh.styleKB} kB` : "",
  );
}
console.log("bundle", report.bundle.uploadKiB, "KiB, gzip", report.bundle.gzipKiB);
console.log("hover Home", JSON.stringify(report.hoverHome));
if (report.prefetch) console.log("one prefetch", `${report.prefetch.statements} stmts, ${report.prefetch.ms} ms (CPU ${report.prefetch.cpuMs}), ${report.prefetch.kB} kB`);
console.log("Home on screen", JSON.stringify(report.homeOnScreen));
console.log("session checks in 5 loads", report.sessionChecksInFiveLoads);
console.log("Home arrives", JSON.stringify(report.homeArrives));
for (const [name, c] of Object.entries(report.cold)) console.log("cold", name.padEnd(14), `first ${c.firstMs} ms (CPU ${c.firstCpuMs}), warm ${c.warmMs} ms (CPU ${c.warmCpuMs})`);
process.exit(0);
