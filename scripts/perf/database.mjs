// Makes the local database anew and fills it with made-up data.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { args, here, tree, require, outDir, SERVER_URL, DATABASE } from "./settings.mjs";

export async function prepareDatabase() {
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
    const modules = ["data", "src"].some((dir) => existsSync(path.join(tree, dir, "access", "receipts-setup.ts"))) ? ["modules.ts"] : [];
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
