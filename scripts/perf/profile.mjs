// Reads computing time from the Worker's own profiler.

import { INSPECTOR_PORT } from "./settings.mjs";

/** CPU milliseconds spent while `during` runs, by script, from the Worker's own profiler. */
export async function profile(during) {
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
