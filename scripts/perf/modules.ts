// Made-up Receipts, Communications and portal data. hiring.seed.ts calls it where the modules exist.
import { sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { sendRequest } from "@/data/access/communications-requests";
import { addItem, getAddForm } from "@/data/access/communications";
import { savePortalLink, savePortalNotice } from "@/data/access/portal";
import { addAccount, addChartYear } from "@/data/access/receipts-setup";
import { blankAnswers } from "@/data/communications/request";
import { churchDate } from "@/data/core/church-date";
import { portalIcons, portalPlaces } from "@/data/core/portal-model";
import { addDays } from "@/data/hiring/start-date";
import { actorFor, ownerDb } from "../../tests/integration/helpers";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

export async function seedModules() {
  const today = churchDate(new Date());
  const users = (await ownerDb().execute(sql`SELECT id, name, email, app_role FROM "user" ORDER BY email`)).rows as { id: string; name: string; email: string; app_role: "admin" }[];
  const row = users.find((u) => u.email === "perf-admin@example.org")!;
  // Everyone has their own receipts and can view and ask; the admin has all of it, finance too.
  await ownerDb().execute(sql`UPDATE "user" SET receipts_level = 'own', communications_level = 'view' WHERE app_role <> 'admin'`);
  await ownerDb().execute(sql`UPDATE "user" SET receipts_level = 'setup', communications_level = 'manage', communications_access = true, finance_access = true WHERE id = ${row.id}`);
  const admin = actorFor({ id: row.id, name: row.name, email: row.email, appRole: row.app_role, onboardingLevel: "manage", receiptsLevel: "setup", communicationsLevel: "manage", financeAccess: true, communicationsAccess: true });
  const year = Number(today.slice(0, 4));
  ok(await addChartYear(admin, { year, copyFrom: null }));
  const accounts: string[] = [];
  for (let n = 0; n < 30; n++) accounts.push(ok(await addAccount(admin, { year, number: String(5000 + n * 10), name: `Account ${n + 1}`, group: `Group ${n % 6}` })).data.accountId);

  // 200 receipts across the year for five people, 50 of them the measured person's.
  const owners = [admin.userId, ...users.filter((u) => u.email.startsWith("perf-staff")).slice(0, 4).map((u) => u.id)];
  for (let i = 0; i < 200; i++) {
    const id = uuidv7();
    const date = addDays(today, -((i * 7) % 350));
    await ownerDb().execute(sql`INSERT INTO receipt (id, owner_id, date, total_cents, vendor, draft) VALUES (${id}, ${owners[i % owners.length]}, ${date}, ${500 + ((i * 137) % 9000)}, ${`Made-up Shop ${i % 23}`}, false)`);
    await ownerDb().execute(sql`INSERT INTO receipt_split (id, receipt_id, account_id, amount_cents, position) VALUES (${uuidv7()}, ${id}, ${accounts[i % accounts.length]}, ${500 + ((i * 137) % 9000)}, 0)`);
  }
  await ownerDb().execute(sql`INSERT INTO receipt_mileage_rate (id, starts_on, rate_ten_thousandths) VALUES (${uuidv7()}, '2020-01-01', 6700)`);
  for (let i = 0; i < 40; i++) {
    await ownerDb().execute(sql`INSERT INTO receipt_trip (id, owner_id, date, miles_hundredths) VALUES (${uuidv7()}, ${owners[i % owners.length]}, ${addDays(today, -((i * 9) % 300))}, ${800 + i * 10})`);
  }

  // A plan of 40 things over the next ten weeks, and 8 requests waiting.
  for (let i = 0; i < 40; i++) {
    ok(await addItem(admin, { title: `Made-up event ${i + 1}`, level: (1 + (i % 3)) as 1, when: "event", eventDate: addDays(today, 3 + ((i * 2) % 70)), eventTime: "", startDate: "", weeks: "", ownerId: admin.userId, audience: "", notes: "" }));
  }
  const { places } = await getAddForm(admin);
  if (places.length === 0) throw new Error("no places");
  for (let i = 0; i < 8; i++) {
    const asker = users.find((u) => u.email === `perf-staff${1 + (i % 6)}@example.org`)!;
    ok(await sendRequest(actorFor({ id: asker.id, name: asker.name, email: asker.email, appRole: "staff" as never, receiptsLevel: "own", communicationsLevel: "view" }), { what: `Made-up request ${i + 1}`, audience: "Families", when: "date", date: addDays(today, 40 + i), note: "", answers: { ...blankAnswers(), needs: ["tell"], text: { why: "Food and company", action: "Come along" } }, askedBy: "" }));
  }
  for (let i = 1; i <= 4; i++) ok(await savePortalLink(admin, null, { name: `Made-up link ${i}`, url: `https://example.org/${i}`, place: portalPlaces[i % portalPlaces.length], icon: portalIcons[0], line: "" }));
  ok(await savePortalNotice(admin, { title: "A made-up notice", line: "For measuring.", lastDay: addDays(today, 7) }));
  await ownerDb().execute(sql`ANALYZE`);
}
