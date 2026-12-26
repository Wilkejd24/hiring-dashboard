import { sql } from "drizzle-orm";
import { ownerDb } from "./helpers";

/** Every row of every table but the sign-in ones and the audit log. */
export async function snapshot() {
  const tables = await ownerDb().execute(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('audit_event', 'session', 'verification') ORDER BY tablename`,
  );
  const out: Record<string, string> = {};
  for (const { tablename } of tables.rows as { tablename: string }[]) {
    const rows = await ownerDb().execute(sql.raw(`SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS h FROM "${tablename}" t`));
    out[tablename] = String(rows.rows[0].h);
  }
  return out;
}
