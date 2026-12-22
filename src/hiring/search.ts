import { asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import * as z from "zod";
import { person } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { currentByRole, versionsOf } from "./candidates";
import type { ApplicationOutcome } from "./model";
import * as schema from "./schema";
import { stageLabel, type StageLabel } from "./setup-definition";

/**
 * Candidate search (E02-REQ-37..39, AD-18). Takes an open transaction and
 * checks no permission: callers reach it through `src/access/search.ts`.
 * Names and email addresses match by `ILIKE` (with `%`, `_` and `\` taken
 * literally); notes and the text of searchable documents that are not
 * removed match by Postgres full text (`websearch_to_tsquery('english', q)`).
 * Step 1 ranks at most 50 applications; step 2 reads their snippets.
 * Snippet text marks each highlight with U+E000 … U+E001: the page turns
 * them into `<mark>` elements and renders everything else as plain text.
 */

export const MIN_QUERY = 2;
export const MAX_QUERY = 200;
export const MAX_RESULTS = 50;
export const MAX_SNIPPETS = 5;

export const HIGHLIGHT_START = "";
export const HIGHLIGHT_END = "";
const HEADLINE_OPTIONS = `StartSel=${HIGHLIGHT_START}, StopSel=${HIGHLIGHT_END}, MaxWords=14, MinWords=8, MaxFragments=1`;
const MARKERS = /[]/g;

export const searchInputSchema = z.object({
  q: z
    .string()
    .trim()
    .min(MIN_QUERY, { error: "Type at least 2 characters." })
    .max(MAX_QUERY, { error: "Keep the search under 200 characters." }),
  roleId: z.uuid().nullable(),
});
export type SearchInput = z.infer<typeof searchInputSchema>;

export type SearchSnippetSource = "name" | "email" | "note" | "document";
export type SearchSnippet = { source: SearchSnippetSource; label: string; text: string };

export type SearchResult = {
  applicationId: string;
  roleId: string;
  roleTitle: string;
  name: string;
  stage: StageLabel;
  outcome: ApplicationOutcome | null;
  snippets: SearchSnippet[];
};

export type SearchRole = { id: string; title: string };

/** `%`, `_` and `\` match themselves in an `ILIKE … ESCAPE '\'` pattern. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Wraps the first case-insensitive occurrence of `q` in `value` in highlight markers. */
export function highlightLiteral(value: string, q: string): string {
  const clean = value.replace(MARKERS, "");
  const at = clean.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return clean;
  return `${clean.slice(0, at)}${HIGHLIGHT_START}${clean.slice(at, at + q.length)}${HIGHLIGHT_END}${clean.slice(at + q.length)}`;
}

const idList = (ids: string[]): SQL => sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);

type RankedRow = { application_id: string; name_hit: boolean; rank: number };
type TextHitRow = { application_id: string; label: string; rank: number; snippet: string };

/**
 * Step 1 (AD-18): application ids, name or email hits first, then total text rank, then newest; at most 50.
 * Archived people are left out (E06-REQ-28).
 */
async function rankApplications(tx: Tx, q: string, roleId: string | null, except: SearchExcept): Promise<string[]> {
  const pattern = likePattern(q);
  const roleFilter = roleId ? sql`and a.role_id = ${roleId}::uuid` : sql``;
  const limitFilter =
    except.roleIds.length === 0
      ? sql``
      : except.applicationIdsKept.length === 0
        ? sql`and a.role_id not in (${idList(except.roleIds)})`
        : sql`and (a.role_id not in (${idList(except.roleIds)}) or a.id in (${idList(except.applicationIdsKept)}))`;
  const { rows } = await tx.execute<RankedRow>(sql`
    with q as (select websearch_to_tsquery('english', ${q}) as query),
    hits as (
      select a.id as application_id, true as name_hit, 0::float8 as rank
        from application a join person p on p.id = a.person_id
       where p.name ilike ${pattern} escape '\\' or coalesce(p.email, '') ilike ${pattern} escape '\\'
      union all
      select n.application_id, false, ts_rank(n.search, q.query)::float8
        from note n, q
       where n.search @@ q.query
      union all
      select ad.application_id, false, ts_rank(dt.search, q.query)::float8
        from document_text dt
        join document d on d.id = dt.document_id and d.removed_at is null
        join application_document ad on ad.document_id = d.id, q
       where dt.status = 'searchable' and dt.search @@ q.query
    )
    select h.application_id, bool_or(h.name_hit) as name_hit, sum(h.rank)::float8 as rank
      from hits h join application a on a.id = h.application_id
      join person ap on ap.id = a.person_id and ap.archived_at is null
     where true ${roleFilter} ${limitFilter}
     group by h.application_id, a.created_at
     order by bool_or(h.name_hit) desc, sum(h.rank) desc, a.created_at desc, h.application_id desc
     limit ${MAX_RESULTS}`);
  return rows.map((r) => r.application_id);
}

/** Step 2: note and document snippets for the ranked applications, best first per application. */
async function textHits(tx: Tx, q: string, ids: string[]): Promise<TextHitRow[]> {
  const { rows } = await tx.execute<TextHitRow>(sql`
    with q as (select websearch_to_tsquery('english', ${q}) as query)
    select n.application_id, 'note:' || u.name as label, ts_rank(n.search, q.query)::float8 as rank,
           ts_headline('english', translate(n.body, ${HIGHLIGHT_START + HIGHLIGHT_END}, ''), q.query, ${HEADLINE_OPTIONS}) as snippet
      from note n join "user" u on u.id = n.author_user_id, q
     where n.application_id in (${idList(ids)}) and n.search @@ q.query
    union all
    select ad.application_id, 'document:' || d.file_name, ts_rank(dt.search, q.query)::float8,
           ts_headline('english', dt.body, q.query, ${HEADLINE_OPTIONS})
      from document_text dt
      join document d on d.id = dt.document_id and d.removed_at is null
      join application_document ad on ad.document_id = d.id, q
     where ad.application_id in (${idList(ids)}) and dt.status = 'searchable' and dt.search @@ q.query
     order by 3 desc, 2 asc`);
  return rows;
}

function textSnippet(row: TextHitRow): SearchSnippet {
  const [kind, ...rest] = row.label.split(":");
  const name = rest.join(":").replace(MARKERS, "");
  return kind === "note"
    ? { source: "note", label: `In a note by ${name}`, text: row.snippet }
    : { source: "document", label: `In ${name}`, text: row.snippet };
}

/** Roles whose applications are left out, except those kept (the role limit; the caller decides). */
export type SearchExcept = { roleIds: string[]; applicationIdsKept: string[] };

/** E02-REQ-37..39: the matching applications with snippets, best first. */
export async function searchCandidatesTx(tx: Tx, input: SearchInput, except: SearchExcept = { roleIds: [], applicationIdsKept: [] }): Promise<SearchResult[]> {
  const ids = await rankApplications(tx, input.q, input.roleId, except);
  if (ids.length === 0) return [];

  const apps = await tx
    .select({
      id: schema.application.id,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      setupVersionId: schema.application.setupVersionId,
      stageId: schema.application.stageId,
      outcome: schema.application.outcome,
      name: person.name,
      email: person.email,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(inArray(schema.application.id, ids));
  const versions = await versionsOf(tx, [...new Set(apps.map((a) => a.roleId))]);
  const current = currentByRole(versions);
  const hits = await textHits(tx, input.q, ids);
  const lower = input.q.toLowerCase();

  const byId = new Map(apps.map((a) => [a.id, a]));
  return ids.flatMap((id) => {
    const a = byId.get(id);
    if (!a) return [];
    const snippets: SearchSnippet[] = [];
    if (a.name.toLowerCase().includes(lower)) snippets.push({ source: "name", label: "In name", text: highlightLiteral(a.name, input.q) });
    if (a.email?.toLowerCase().includes(lower)) snippets.push({ source: "email", label: "In email", text: highlightLiteral(a.email, input.q) });
    for (const hit of hits) if (hit.application_id === id) snippets.push(textSnippet(hit));
    return [
      {
        applicationId: a.id,
        roleId: a.roleId,
        roleTitle: a.roleTitle,
        name: a.name,
        stage: stageLabel(a.stageId, versions.get(a.setupVersionId)!, current.get(a.roleId)!),
        outcome: a.outcome,
        snippets: snippets.slice(0, MAX_SNIPPETS),
      },
    ];
  });
}

/** The "In" menu (E02-UX-92): every role, by title. */
export async function searchRolesTx(tx: Tx): Promise<SearchRole[]> {
  return tx.select({ id: schema.role.id, title: schema.role.title }).from(schema.role).orderBy(asc(schema.role.title), asc(schema.role.id));
}
