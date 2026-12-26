// Times the first request to a freshly started Worker, and the next one.

import { args, BASE, median } from "./settings.mjs";
import { startWorker } from "./worker.mjs";
import { profile } from "./profile.mjs";
import { timed } from "./requests.mjs";

export async function cold(seed) {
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
