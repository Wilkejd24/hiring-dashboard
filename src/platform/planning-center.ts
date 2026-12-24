/**
 * Story 22.9: the one module that talks to Planning Center. It only ever reads the calendar. Callers never see a
 * response body: every failure is a `PlanningCenterError` of one of two kinds, holding nothing from Planning Center, so
 * neither the key nor an event can reach a log.
 *
 * `PLANNING_CENTER_TRANSPORT=fake` answers with made-up events and calls nothing (tests). Never set it on a deployed
 * Worker.
 */

export type PlanningCenterKey = { id: string; secret: string };

/** `refused`: the key is not accepted, or may not read the calendar. `unavailable`: anything else. */
export class PlanningCenterError extends Error {
  constructor(readonly kind: "refused" | "unavailable") {
    super(`Planning Center call failed: ${kind}`);
    this.name = "PlanningCenterError";
  }
}

/** Fetches a path of the calendar and gives back its JSON. */
export type PlanningCenterGet = (path: string, key: PlanningCenterKey) => Promise<unknown>;

const BASE = "https://api.planningcenteronline.com/calendar/v2";
const TIMEOUT_MS = 10_000;

/** A page of a hundred events is far smaller. */
const MOST_BYTES = 5_000_000;

async function textUpTo(response: Response, most: number): Promise<string> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (let size = 0; ; ) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > most) {
      await reader.cancel().catch(() => {});
      throw new Error("too large");
    }
    text += decoder.decode(value, { stream: true });
  }
}

const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

const real: PlanningCenterGet = async (path, key) => {
  let response: Response;
  // Workers knows only "follow" and "manual". A redirect is then an answer that is not ok, and is not followed.
  try {
    response = await fetch(`${BASE}${path}`, { headers: { Authorization: `Basic ${base64(`${key.id}:${key.secret}`)}`, "User-Agent": "staff-portal/1.0" }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new PlanningCenterError("unavailable");
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new PlanningCenterError(response.status === 401 || response.status === 403 ? "refused" : "unavailable");
  }
  try {
    return JSON.parse(await textUpTo(response, MOST_BYTES)) as unknown;
  } catch {
    throw new PlanningCenterError("unavailable");
  }
};

/** Made-up events, counted from today. A key whose secret is "wrong" is refused. */
const fake: PlanningCenterGet = async (_path, key) => {
  if (key.secret === "wrong") throw new PlanningCenterError("refused");
  const at = (days: number, hour: number) => new Date(Math.floor(Date.now() / 86_400_000) * 86_400_000 + days * 86_400_000 + hour * 3_600_000).toISOString();
  const rows = [
    { event: "9001", name: "Parent night", starts: at(18, 24), recurrence: "None", location: "Room 12 - 1 Elm Street, Springfield", shown: true },
    { event: "9002", name: "Serve day", starts: at(30, 15), recurrence: "None", location: "", shown: true },
    { event: "9003", name: "Choir practice", starts: at(3, 24), recurrence: "Weekly", location: "Room 4", shown: true },
    { event: "9004", name: "Office closed for painting", starts: at(5, 15), recurrence: "None", location: "", shown: false },
  ];
  return {
    data: rows.map((r, i) => ({ type: "EventInstance", id: String(i + 1), attributes: { name: r.name, starts_at: r.starts, all_day_event: false, recurrence: r.recurrence, location: r.location }, relationships: { event: { data: { type: "Event", id: r.event } } } })),
    included: rows.map((r) => ({ type: "Event", id: r.event, attributes: { name: r.name, visible_in_church_center: r.shown } })),
    links: {},
  };
};

let override: PlanningCenterGet | null = null;

/** Tests: answer instead of Planning Center; null restores the default. */
export function setPlanningCenterForTests(get: PlanningCenterGet | null) {
  override = get;
}

export const PAGE = 100;
/** More than this many pages is not a church calendar for half a year. */
const MOST_PAGES = 10;

/** Every page of what is on the calendar from `from` to `to` (instants), earliest first. */
export async function readCalendar(key: PlanningCenterKey, from: Date, to: Date): Promise<unknown[]> {
  const get = override ?? (process.env.PLANNING_CENTER_TRANSPORT === "fake" ? fake : real);
  const pages: unknown[] = [];
  for (let n = 0; n < MOST_PAGES; n++) {
    const query = new URLSearchParams({ include: "event", order: "starts_at", per_page: String(PAGE), offset: String(n * PAGE), "where[starts_at][gte]": from.toISOString(), "where[starts_at][lte]": to.toISOString() });
    const page = await get(`/event_instances?${query}`, key);
    pages.push(page);
    if (!(page as { links?: { next?: unknown } } | null)?.links?.next) return pages;
  }
  // Not all of it: better the copy we have than a cut-off one.
  throw new PlanningCenterError("unavailable");
}
