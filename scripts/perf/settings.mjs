// The options the measurements were started with, and the paths and ports every part uses.

import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import path from "node:path";

export const { values: args } = parseArgs({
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
export const here = path.dirname(fileURLToPath(import.meta.url));
export const tree = path.resolve(args.tree);
export const require = createRequire(path.join(tree, "package.json"));
export const outDir = path.resolve(args.out ?? path.join(tree, ".data", "perf"));
mkdirSync(outDir, { recursive: true });

export const SERVER_URL = process.env.PERF_DATABASE_URL ?? "postgres://hd:hd@localhost:5432";
export const DATABASE = `hd_perf_${args.label}`;
export const PROXY_PORT = 6543;
export const PORT = 8799;
export const INSPECTOR_PORT = 9339;
export const BASE = `http://localhost:${PORT}`;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length ? Math.round(sorted[Math.floor(sorted.length / 2)]) : null;
};
