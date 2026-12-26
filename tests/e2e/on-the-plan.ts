import type { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { planDates } from "../../data/communications/dates";
import type { Level, PlaceRule } from "../../data/communications/model";
import { churchDate } from "../../data/core/church-date";

/** Puts something made up on the plan as a yes to a request would, with the days its level gives it. Returns its id. */
export async function putOnPlan(pool: Pool, item: { title: string; date: string; level: Level; owner: string }): Promise<string> {
  const { rows: places } = await pool.query(`SELECT id, name, column_name AS "columnName", icon, weekday, spots, position, in_use AS "inUse", first_only AS "firstOnly", instead_of AS "insteadOf" FROM communication_place ORDER BY position`);
  const { rows: levels } = await pool.query<{ place_id: string; level: Level; weeks: number }>("SELECT place_id, level, weeks FROM communication_level");
  const rules = places.map((p) => ({ ...p, weeks: Object.fromEntries(levels.filter((l) => l.place_id === p.id).map((l) => [l.level, l.weeks])) })) as PlaceRule[];
  const today = churchDate(new Date());
  const id = uuidv7();
  const { rows: owner } = await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [item.owner]);
  const ownerId = owner[0]!.id;
  await pool.query(`INSERT INTO communication_item (id, title, level, event_date, event_time, owner_id, created_by, dated_on) VALUES ($1, $2, $3, $4, '6:30 pm', $5, $5, $6)`, [id, item.title, item.level, item.date, ownerId, today]);
  for (const p of planDates(rules, { kind: "event", date: item.date }, item.level, today)) {
    if (p.days.length === 0) continue;
    const placeId = uuidv7();
    await pool.query("INSERT INTO communication_item_place (id, item_id, place_id, owner_id) VALUES ($1, $2, $3, $4)", [placeId, id, p.placeId, ownerId]);
    for (const day of p.days) await pool.query("INSERT INTO communication_item_date (id, item_place_id, day) VALUES ($1, $2, $3)", [uuidv7(), placeId, day]);
  }
  return id;
}
