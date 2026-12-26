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

import { readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { args, tree, outDir, BASE } from "./settings.mjs";
import { startProxy } from "./proxy.mjs";
import { build, bundle, startWorker } from "./worker.mjs";
import { measureRequest, arrives } from "./requests.mjs";
import { prepareDatabase } from "./database.mjs";
import { pagesFor } from "./pages.mjs";
import { browse } from "./browser.mjs";
import { cold } from "./cold-start.mjs";

const report = { label: args.label, delayMsEachWay: Number(args.delay), pages: {} };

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
