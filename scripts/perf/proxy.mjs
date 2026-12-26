// Stands between the Worker and the database: adds a delay each way and counts the statements.

import net from "node:net";
import { args, SERVER_URL, PROXY_PORT } from "./settings.mjs";

export const counter = { statements: 0, connections: 0, sql: [] };
export const reset = () => Object.assign(counter, { statements: 0, connections: 0, sql: [] });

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

export function startProxy() {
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
