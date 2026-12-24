/**
 * TEMPORARY (perf measuring): one log line per staff page request, saying how much of it was waiting on the database.
 * The line holds a route pattern from the list below (never the real path or an id), counts and milliseconds: no SQL,
 * no parameters, nothing about the user. To remove: delete this file, its two calls in worker.ts and one in db.ts.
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

/** `connections` holds each connection's summed statement time, by the order it was opened. */
type Stats = { statements: number; connections: number[]; waitMs: number; beside: number; turn: number; open: number; peakOpen: number };

// worker.ts and the app are bundled apart, so the list they share sits on the isolate's global object.
const global_ = globalThis as typeof globalThis & { __dbTiming?: WeakMap<object, Stats> };
const requests = (global_.__dbTiming ??= new WeakMap<object, Stats>());
// Filled and read by db.ts's own bundle only.
const pools = new WeakMap<object, Stats>();

/** A read of an access check: sent on a spare connection, or left to take its turn on the transaction's. */
export function countRead(pool: object, where: "beside" | "turn"): void {
  const stats = pools.get(pool);
  if (stats) stats[where] += 1;
}

type Client = { query: (...args: unknown[]) => unknown };

/** Counts the statements of this request's pool, when its request is being timed. */
export function timeQueries(pool: { on(event: "connect" | "remove", listener: (client: never) => void): unknown }, ctx: object): void {
  const stats = requests.get(ctx);
  if (!stats) return;
  pools.set(pool, stats);
  pool.on("remove", () => {
    stats.open -= 1;
  });
  pool.on("connect", (client: Client) => {
    stats.peakOpen = Math.max(stats.peakOpen, (stats.open += 1));
    const connection = stats.connections.push(0) - 1;
    const query = client.query.bind(client);
    client.query = (...args: unknown[]) => {
      const start = Date.now();
      const done = () => {
        const ms = Date.now() - start;
        stats.statements += 1;
        stats.waitMs += ms;
        stats.connections[connection] += ms;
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

/**
 * Starts timing a staff page request (null for anything else). `finish` logs the line once the whole body has gone,
 * as a page's queries run while it streams. A request with no statements (a prefetch) logs nothing.
 */
export function startTiming(request: Request, ctx: { waitUntil(promise: Promise<unknown>): void }) {
  const route = staffRoute(new URL(request.url).pathname);
  if (!route) return null;
  const stats: Stats = { statements: 0, connections: [], waitMs: 0, beside: 0, turn: 0, open: 0, peakOpen: 0 };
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
