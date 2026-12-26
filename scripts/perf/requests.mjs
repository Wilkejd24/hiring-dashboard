// Times single requests: how long, how many statements, and when each part of a page arrives.

import { args, sleep, median } from "./settings.mjs";
import { counter, reset } from "./proxy.mjs";
import { profile } from "./profile.mjs";

export async function timed(url, headers) {
  const start = performance.now();
  const response = await fetch(url, { headers, redirect: "manual" });
  const first = performance.now() - start;
  const body = Buffer.from(await response.arrayBuffer());
  return { status: response.status, firstByteMs: first, ms: performance.now() - start, bytes: body.length };
}

/** Median of `warm` requests after two that are thrown away, with the statements of the last one. */
export async function measureRequest(url, headers) {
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
export async function arrives(url, headers, markers) {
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
