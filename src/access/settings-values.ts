import { count, eq, isNull } from "drizzle-orm";
import { readConnection } from "@/src/communications/planning-center";
import { listPlaces, readDesignUrl } from "@/src/communications/plan";
import { churchDate } from "@/src/core/church-date";
import { errorFields } from "@/src/core/log";
import * as core from "@/src/core/schema";
import { messageTemplate } from "@/src/comms/schema";
import { calendarConnection, interviewTemplate, onboardingTemplate } from "@/src/hiring/schema";
import { can, type Permission, type Who } from "@/src/identity/permissions";
import { getDb, type Tx } from "@/src/platform/db";
import { listAccounts, listChartYears } from "@/src/receipts/accounts";
import { pickChartYear } from "@/src/receipts/chart-year";
import { rateForDate } from "@/src/receipts/mileage";
import { listRates } from "@/src/receipts/rates";
import { readChurchReportEmails, readReceiptSettings } from "@/src/receipts/settings";
import { readChurchPlace } from "@/src/receipts/trips";
import { readDeciders } from "@/src/time-off/queries";

/**
 * Story 19.7: what each row of the Settings page says is set now. Each is a count or one word, never a name or an
 * address, and is read only for rows the viewer may open (the row's own permission), so nothing is recorded: opening
 * the setting is what the access log follows.
 */
export type SettingValueKey =
  | "people"
  | "messageTemplates"
  | "interviewTemplates"
  | "calendar"
  | "checklists"
  | "accounts"
  | "mileageRate"
  | "churchAddress"
  | "reportEmails"
  | "places"
  | "designSite"
  | "planningCenter"
  | "timeOff";

export type SettingValue = { text: string; warn?: boolean };

const notSet: SettingValue = { text: "Not set", warn: true };
const none = "None yet";
const many = (n: number, one: string, plural: string) => (n === 0 ? none : `${n} ${n === 1 ? one : plural}`);
const active = (n: number) => (n === 0 ? none : `${n} active`);

const counted = async (query: Promise<{ n: number }[]>) => (await query)[0]?.n ?? 0;

const READS: Record<SettingValueKey, (now: Date) => Promise<SettingValue>> = {
  people: async () => ({ text: many(await counted(getDb().select({ n: count() }).from(core.user).where(eq(core.user.active, true))), "person", "people") }),
  messageTemplates: async () => ({ text: active(await counted(getDb().select({ n: count() }).from(messageTemplate).where(isNull(messageTemplate.retiredAt)))) }),
  interviewTemplates: async () => {
    const n = await counted(getDb().select({ n: count() }).from(interviewTemplate));
    return { text: n === 0 ? none : String(n) };
  },
  calendar: async () => {
    const [row] = await getDb().select({ status: calendarConnection.status }).from(calendarConnection).limit(1);
    if (!row) return { text: "Not connected", warn: true };
    return row.status === "connected" ? { text: "Connected" } : { text: "Reconnect needed", warn: true };
  },
  checklists: async () => ({ text: active(await counted(getDb().select({ n: count() }).from(onboardingTemplate).where(isNull(onboardingTemplate.retiredAt)))) }),
  accounts: async (now) => {
    const db = getDb();
    const year = pickChartYear((await listChartYears(db)).map((y) => y.year), Number(churchDate(now).slice(0, 4)));
    if (year === null) return notSet;
    return { text: many((await listAccounts(db, year)).filter((a) => !a.retired).length, "account", "accounts") };
  },
  mileageRate: async (now) => {
    const rate = rateForDate(await listRates(getDb()), churchDate(now));
    // Held in ten-thousandths of a dollar; a rate reads in cents.
    return rate ? { text: `${rate.rate / 100}¢ a mile` } : notSet;
  },
  churchAddress: async () => ((await readChurchPlace(getDb())) ? { text: "Set" } : notSet),
  reportEmails: async () => ((await readChurchReportEmails(getDb())) ? { text: "Set" } : notSet),
  places: async () => ({ text: many((await listPlaces(getDb())).filter((p) => p.inUse).length, "place", "places") }),
  planningCenter: async () => {
    const found = await readConnection(getDb());
    return !found ? { text: "Not connected" } : found.refused ? { text: "Needs connecting again", warn: true } : { text: "Connected" };
  },
  timeOff: async (now) => {
    const found = await readDeciders(getDb() as unknown as Tx, churchDate(now));
    return !found ? notSet : found.approver.active && found.backup.active ? { text: "Set" } : { text: "Choose someone", warn: true };
  },
  designSite: async () => ((await readDesignUrl(getDb())) ? { text: "Set" } : notSet),
};

/** The values of these rows, read together. One that cannot be read is left out. */
export async function readSettingValues(who: Who, settings: readonly { href: string; permission: Permission; value?: SettingValueKey }[], now: Date = new Date()): Promise<Partial<Record<string, SettingValue>>> {
  const read = settings.flatMap((s) => (s.value && can(who, s.permission) ? [{ href: s.href, value: s.value }] : []));
  const results = await Promise.allSettled(read.map((r) => READS[r.value](now)));
  const values: Partial<Record<string, SettingValue>> = {};
  results.forEach((result, i) => {
    if (result.status === "fulfilled") values[read[i]!.href] = result.value;
    else console.error("setting value not read", { setting: read[i]!.value, ...errorFields(result.reason) });
  });
  return values;
}
