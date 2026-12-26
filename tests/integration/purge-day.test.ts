import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatPurgeDay, PURGE_CRON_UTC, purgeRunAt } from "@/components/formatting/format";
import { PURGE_STARTS_ON } from "@/data/hiring/retention";

/** E07-REQ-105: a purge date is the Central date on which the daily purge runs. */
describe("purge day (E07-REQ-105)", () => {
  it("matches the cron in wrangler.jsonc", () => {
    const crons = [...readFileSync("wrangler.jsonc", "utf8").matchAll(/"(\d+) (\d+) \* \* \*"/g)].map((m) => ({ minute: Number(m[1]), hour: Number(m[2]) }));
    expect(crons).toContainEqual({ hour: PURGE_CRON_UTC.hour, minute: PURGE_CRON_UTC.minute });
  });

  it("a record due at 05:00 UTC on Feb 2 is purged by that day's run", () => {
    expect(formatPurgeDay(new Date("2027-02-02T05:00:00Z"))).toBe("Feb 2, 2027");
  });

  it("a record due after that day's run waits for the next day's run", () => {
    expect(formatPurgeDay(new Date("2027-02-02T10:00:00Z"))).toBe("Feb 3, 2027");
    expect(purgeRunAt(new Date("2027-02-02T08:17:00Z")).toISOString()).toBe("2027-02-02T08:17:00.000Z");
    expect(purgeRunAt(new Date("2027-02-02T08:17:01Z")).toISOString()).toBe("2027-02-03T08:17:00.000Z");
  });

  it("the purge start date reads Feb 1, 2027 (first run is 02:17 Central that day)", () => {
    expect(formatPurgeDay(PURGE_STARTS_ON)).toBe("Feb 1, 2027");
  });

  it("the run's Central date is its UTC date in winter and summer", () => {
    expect(formatPurgeDay(new Date("2027-07-15T00:00:00Z"))).toBe("Jul 15, 2027");
    expect(formatPurgeDay(new Date("2027-12-31T23:59:00Z"))).toBe("Jan 1, 2028");
  });
});
