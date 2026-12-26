import net from "node:net";
import { Client } from "pg";
import { describe, expect, it } from "vitest";
import { corkWrites } from "@/data/platform/cork";
import { TEST_DATABASE_URL } from "./test-env";

/** Story 19.12: a socket with no `cork`, as the Worker's is, sends a statement as one write once given one. */

/** Hides a connected socket's `cork`, and counts the writes that reach the network. */
function bare(socket: net.Socket) {
  const sent = { writes: 0 };
  const write = socket.write.bind(socket) as (...args: unknown[]) => boolean;
  Object.assign(socket, {
    cork: undefined,
    uncork: undefined,
    write: (...args: unknown[]) => {
      sent.writes += 1;
      return write(...args);
    },
  });
  return sent;
}

async function writesFor(fix: boolean) {
  const socket = new net.Socket();
  const client = new Client({ connectionString: TEST_DATABASE_URL, stream: () => socket });
  await client.connect();
  // After connecting, as in the pool: Node puts a socket's own `write` back when it connects.
  const sent = bare(socket);
  if (fix) corkWrites(socket as never);
  const answers: unknown[] = [];
  answers.push((await client.query("select $1::int as n", [7])).rows);
  answers.push((await client.query("select 'plain' as word")).rows);
  answers.push(await client.query("select 1 / $1::int", [0]).catch((e: { code: string }) => e.code));
  // Still usable after the error, and with a value longer than one network packet.
  const long = "x".repeat(200_000);
  answers.push((await client.query("select length($1::text) as n", [long])).rows);
  const writes = sent.writes;
  await client.end();
  return { writes, answers };
}

describe("corkWrites", () => {
  it("sends each statement as one write, with the same answers and errors", async () => {
    const before = await writesFor(false);
    const after = await writesFor(true);
    expect(after.answers).toEqual([[{ n: 7 }], [{ word: "plain" }], "22012", [{ n: 200_000 }]]);
    expect(after.answers).toEqual(before.answers);
    expect(after.writes).toBe(4);
    expect(before.writes).toBeGreaterThan(12);
  });

  it("leaves a socket that can cork as it is", () => {
    const socket = new net.Socket();
    const { write, cork } = socket;
    corkWrites(socket as never);
    expect(socket.write).toBe(write);
    expect(socket.cork).toBe(cork);
  });
});
