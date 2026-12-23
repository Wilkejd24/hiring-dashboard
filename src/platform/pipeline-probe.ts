/**
 * TEMPORARY (perf measuring): does pg's pipeline mode work through Hyperdrive? Run from the tick a few times a day on
 * its own connection, never the app's pool. Every statement is a select of constants inside a read-only transaction
 * that is rolled back: no table is read. Logs one `pipeline_probe` line of durations, yes/no answers and a safe error
 * code. To remove: delete this file and its two lines in worker.ts.
 */
import { Client, type ClientConfig } from "pg";
import { CHURCH_TIME_ZONE } from "../core/church-date";
import { errorFields } from "../core/log";

/** The tick at a quarter past these hours, church time, when the database is awake for the sweep anyway. */
export const PROBE_HOURS = [9, 12, 15, 18] as const;
const PROBE_MINUTE = 15;
const LIMIT_MS = 5_000;
const COUNT = 10;

const churchClock = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, hour: "numeric", minute: "numeric", hourCycle: "h23" });

export function isProbeTick(scheduledTime: unknown): boolean {
  if (typeof scheduledTime !== "number" || !Number.isFinite(scheduledTime)) return false;
  const parts = Object.fromEntries(churchClock.formatToParts(new Date(scheduledTime)).map((p) => [p.type, Number(p.value)]));
  return (PROBE_HOURS as readonly number[]).includes(parts.hour) && parts.minute === PROBE_MINUTE;
}

export type ProbeResult = {
  sequentialOk: boolean;
  sequentialMs: number | null;
  pipelinedOk: boolean;
  pipelinedMs: number | null;
  errorCaseOk: boolean;
  timedOut: boolean;
  error?: string;
  code?: string;
};

const numbers = Array.from({ length: COUNT }, (_, i) => i + 1);
const inOrder = (rows: { rows: { n: number }[] }[]) => rows.every((r, i) => r.rows[0]?.n === i + 1);

async function transaction<T>(client: Client, run: () => Promise<T>): Promise<T> {
  await client.query("BEGIN READ ONLY");
  const result = await run();
  await client.query("ROLLBACK");
  return result;
}

export async function probe(connectionString: string): Promise<ProbeResult> {
  const result: ProbeResult = { sequentialOk: false, sequentialMs: null, pipelinedOk: false, pipelinedMs: null, errorCaseOk: false, timedOut: false };
  const open: Client[] = [];
  const connect = async (config: ClientConfig & { pipeline?: boolean }) => {
    const client = new Client({ ...config, connectionString, connectionTimeoutMillis: LIMIT_MS });
    client.on("error", () => {});
    open.push(client);
    await client.connect();
    return client;
  };
  const select = (client: Client, n: number) => client.query<{ n: number }>("select $1::int as n", [n]);

  const run = async () => {
    const plain = await connect({});
    await transaction(plain, async () => {
      const start = Date.now();
      const rows = [];
      for (const n of numbers) rows.push(await select(plain, n));
      result.sequentialMs = Date.now() - start;
      result.sequentialOk = inOrder(rows);
    });

    const piped = await connect({ pipeline: true });
    await transaction(piped, async () => {
      const start = Date.now();
      const rows = await Promise.all(numbers.map((n) => select(piped, n)));
      result.pipelinedMs = Date.now() - start;
      result.pipelinedOk = inOrder(rows);
    });

    // One statement in the middle fails: those before answer, it reports its own error, those after are refused
    // because the transaction is aborted, and ROLLBACK leaves the connection usable.
    await piped.query("BEGIN READ ONLY");
    const failing = 5;
    const answers = await Promise.allSettled(
      numbers.map((n, i) => (i === failing ? piped.query("select 1 / $1::int as n", [0]) : select(piped, n))),
    );
    await piped.query("ROLLBACK");
    const after = await select(piped, 42);
    result.errorCaseOk =
      after.rows[0]?.n === 42 &&
      answers.every((a, i) =>
        i < failing
          ? a.status === "fulfilled" && a.value.rows[0]?.n === i + 1
          : a.status === "rejected" && (a.reason as { code?: string }).code === (i === failing ? "22012" : "25P02"),
      );
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const work = run();
    work.catch(() => {}); // it may still fail after the limit has been reported
    await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          result.timedOut = true;
          reject(new Error("probe limit"));
        }, LIMIT_MS);
      }),
    ]);
  } catch (error) {
    Object.assign(result, errorFields(error));
  } finally {
    clearTimeout(timer);
    for (const client of open) {
      // A stuck statement would hold `end` open: cut the socket then.
      if (result.timedOut) (client as unknown as { connection: { stream: { destroy(): void } } }).connection.stream.destroy();
      else await client.end().catch(() => {});
    }
  }
  return { ...result };
}

/** Never throws: the tick's other work has already run, and nothing here may fail it. */
export async function runPipelineProbe(connectionString: string): Promise<void> {
  try {
    console.log("pipeline_probe", await probe(connectionString));
  } catch (failure) {
    console.error("pipeline_probe.failed", errorFields(failure));
  }
}
