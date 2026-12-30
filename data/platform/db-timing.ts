/**
 * TEMPORARY (perf measuring): one log line per staff page request, saying how much of it was waiting on the database.
 * The line holds a route pattern from the list below (never the real path or an id), counts and milliseconds: no SQL,
 * no parameters, nothing about the user.
 *
 * To tell the three kinds of slowness apart: `connectMs` (one per connection) is opening it; `firstAnswerMs` is from
 * opening to its first statement's answer, long when the database has to wake behind a connection that opened quickly;
 * `slowestStatementMs` is the worst single statement; `sinceLastAskedS` is how long this Worker instance had not asked
 * the database anything (null: it never had).
 *
 * To remove: delete this file, its two calls in worker.ts and one in db.ts.
 */

/** Every staff page (tests/integration/db-timing.test.ts checks the list against `app/(staff)`). */
export const STAFF_ROUTES = [
  "/",
  "/access-log",
  "/alerts",
  "/communications",
  "/communications/calendar",
  "/communications/to-do",
  "/communications/requests",
  "/communications/requests/new",
  "/communications/requests/[id]/edit",
  "/communications/requests/[id]/brief",
  "/communications/requests/[id]",
  // Before "[id]" come the fixed names: the first pattern that fits is the one used.
  "/communications/[id]",
  "/communications/[id]/edit",
  "/getting-started",
  "/getting-started/phone",
  "/keep-in-mind",
  "/my-calendar",
  "/my-tasks",
  "/time-off",
  "/settings/time-off",
  "/onboarding",
  "/onboarding/[applicationId]",
  "/receipts",
  "/receipts/check/[id]",
  "/receipts/finance",
  "/receipts/finance/[id]",
  "/receipts/finance/left/[id]",
  "/receipts/hand-in",
  "/receipts/mileage",
  // Before "[id]": the first pattern that fits is the one used.
  "/receipts/mileage/new",
  "/receipts/mileage/places",
  "/receipts/send-to",
  "/receipts/mileage/[id]",
  "/receipts/practice/[step]",
  "/receipts/spending",
  "/records",
  "/reports",
  "/roles",
  "/roles/[roleId]",
  "/roles/[roleId]/applications/[applicationId]",
  "/roles/[roleId]/boards",
  "/roles/[roleId]/committee",
  "/roles/[roleId]/compare",
  "/roles/[roleId]/decisions",
  "/roles/[roleId]/import",
  "/roles/[roleId]/review",
  "/roles/[roleId]/setup",
  "/search",
  "/settings",
  "/settings/access-log",
  "/settings/calendar",
  "/settings/communications",
  "/settings/communications/deadlines",
  "/settings/communications/design-site",
  "/settings/communications/places",
  "/settings/communications/planning-center",
  "/settings/home",
  "/settings/interviews",
  "/settings/onboarding",
  // Before "[id]": the first pattern that fits is the one used.
  "/settings/onboarding/good-to-know",
  "/settings/onboarding/offboarding",
  "/onboarding/leaving/[id]",
  "/settings/onboarding/[id]",
  "/settings/receipts",
  "/settings/receipts/accounts",
  "/settings/receipts/church",
  "/settings/receipts/reports",
  "/settings/receipts/mileage",
  "/settings/receipts/move",
  "/settings/records",
  "/settings/templates",
  "/settings/users",
  // Before "[id]", as above.
  "/settings/users/add",
  "/settings/users/[id]",
  "/settings/website",
  "/templates",
  "/today",
  "/users",
  "/users/[id]",
] as const;

export function staffRoute(pathname: string): string | null {
  const parts = pathname.split("/");
  return (
    STAFF_ROUTES.find((route) => {
      const wanted = route.split("/");
      return wanted.length === parts.length && wanted.every((w, i) => (w.startsWith("[") ? parts[i] !== "" : w === parts[i]));
    }) ?? null
  );
}

/** The lists hold one number for each connection, by the order it was opened; `connections` its summed statement time. */
type Stats = { statements: number; connections: number[]; connectMs: (number | null)[]; firstAnswerMs: (number | null)[]; slowestMs: number; sinceLastAskedMs: number | null | undefined; waitMs: number; beside: number; turn: number; open: number; peakOpen: number };

// worker.ts and the app are bundled apart, so the list they share sits on the isolate's global object.
const global_ = globalThis as typeof globalThis & { __dbTiming?: WeakMap<object, Stats>; __dbAskedAt?: number };
const requests = (global_.__dbTiming ??= new WeakMap<object, Stats>());
// Filled and read by db.ts's own bundle only.
const pools = new WeakMap<object, Stats>();

/** A read of an access check: sent on a spare connection, or left to take its turn on the transaction's. */
export function countRead(pool: object, where: "beside" | "turn"): void {
  const stats = pools.get(pool);
  if (stats) stats[where] += 1;
}

type Client = { query: (...args: unknown[]) => unknown; openedAt?: number };

/**
 * Counts the statements of this request's pool, when its request is being timed. Every pool's statements, timed or not,
 * note when this instance last asked the database.
 */
export function timeQueries(pool: { on(event: "connect" | "remove", listener: (client: never) => void): unknown }, ctx: object): void {
  const stats = requests.get(ctx);
  if (stats) {
    pools.set(pool, stats);
    pool.on("remove", () => {
      stats.open -= 1;
    });
    noteOpening(pool);
  }
  pool.on("connect", (client: Client) => {
    let connection = 0;
    if (stats) {
      stats.peakOpen = Math.max(stats.peakOpen, (stats.open += 1));
      connection = stats.connections.push(0) - 1;
      stats.connectMs[connection] = client.openedAt === undefined ? null : Date.now() - client.openedAt;
      stats.firstAnswerMs[connection] = null;
    }
    const query = client.query.bind(client);
    client.query = (...args: unknown[]) => {
      const start = Date.now();
      // Taken before this statement is noted: the first of a request says how long the instance had been quiet.
      if (stats && stats.sinceLastAskedMs === undefined) stats.sinceLastAskedMs = global_.__dbAskedAt === undefined ? null : start - global_.__dbAskedAt;
      global_.__dbAskedAt = start;
      if (!stats) return query(...args);
      const done = () => {
        const now = Date.now();
        const ms = now - start;
        stats.statements += 1;
        stats.waitMs += ms;
        stats.connections[connection] += ms;
        stats.slowestMs = Math.max(stats.slowestMs, ms);
        stats.firstAnswerMs[connection] ??= now - (client.openedAt ?? start);
      };
      const callback = args.at(-1);
      if (typeof callback === "function") {
        args[args.length - 1] = (...answer: unknown[]) => {
          done();
          callback(...answer);
        };
        return query(...args);
      }
      const answer = query(...args);
      if (answer && typeof (answer as PromiseLike<unknown>).then === "function") (answer as PromiseLike<unknown>).then(done, done);
      return answer;
    };
  });
}

/** `pg` says when a connection is open, not when it was begun: the pool's clients are made to note that themselves. */
function noteOpening(pool: object): void {
  const made = pool as { Client?: new (...args: unknown[]) => object };
  const Base = made.Client;
  if (!Base) return;
  made.Client = class extends Base {
    openedAt = Date.now();
  };
}

/**
 * Starts timing a staff page request (null for anything else). `finish` logs the line once the whole body has gone,
 * as a page's queries run while it streams. A request with no statements (a prefetch) logs nothing.
 */
export function startTiming(request: Request, ctx: { waitUntil(promise: Promise<unknown>): void }) {
  const route = staffRoute(new URL(request.url).pathname);
  if (!route) return null;
  const stats: Stats = { statements: 0, connections: [], connectMs: [], firstAnswerMs: [], slowestMs: 0, sinceLastAskedMs: undefined, waitMs: 0, beside: 0, turn: 0, open: 0, peakOpen: 0 };
  requests.set(ctx, stats);
  const kind = request.method !== "GET" ? "action" : request.headers.has("rsc") ? "click" : "load";
  const start = Date.now();
  const log = () => {
    if (stats.statements === 0) return;
    console.log("page_timing", {
      route,
      kind,
      statements: stats.statements,
      connections: stats.connections.length,
      peakOpen: stats.peakOpen,
      readsBeside: stats.beside,
      readsInTurn: stats.turn,
      dbWaitMs: stats.waitMs,
      // One connection's statements run one after another. This is the busiest one, not the longest chain across them.
      busiestConnectionMs: Math.max(0, ...stats.connections),
      connectMs: stats.connectMs,
      firstAnswerMs: stats.firstAnswerMs,
      slowestStatementMs: stats.slowestMs,
      sinceLastAskedS: stats.sinceLastAskedMs == null ? null : Math.round(stats.sinceLastAskedMs / 1000),
      totalMs: Date.now() - start,
    });
  };
  return {
    finish(response: Response): Response {
      if (!response.body) {
        log();
        return response;
      }
      const through = new TransformStream();
      // A reader that goes away rejects the pipe; the line is still written.
      ctx.waitUntil(response.body.pipeTo(through.writable).then(log, log));
      return new Response(through.readable, response);
    },
  };
}
