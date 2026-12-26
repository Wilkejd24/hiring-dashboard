// Builds the Worker, weighs its bundle and runs it under `wrangler dev`.

import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { args, tree, outDir, SERVER_URL, DATABASE, PROXY_PORT, PORT, INSPECTOR_PORT, BASE, sleep } from "./settings.mjs";

const VARS = {
  BETTER_AUTH_URL: BASE,
  // The seed signs in with these (tests/integration/setup-env.ts), so the session cookie works here.
  BETTER_AUTH_SECRET: "test-only-secret-0123456789abcdefghijklmnopqrstuvwxyz",
  FILE_LINK_SECRET: "test-only-file-link-secret-0123456789abcdefghijklmnop",
  EMAIL_FROM: "Hiring dashboard <test@example.org>",
};

const run = (command, argv, options = {}) =>
  execFileSync(command, argv, { cwd: tree, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, ...options });

export function build() {
  if (args["no-build"] && existsSync(path.join(tree, ".open-next", "worker.js"))) return;
  if (existsSync(path.join(tree, "scripts", "copy-pdfjs.mjs"))) run("node", ["scripts/copy-pdfjs.mjs"]);
  run("npx", ["opennextjs-cloudflare", "build"]);
}

export function bundle() {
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

export async function startWorker() {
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
