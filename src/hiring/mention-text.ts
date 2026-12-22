/**
 * Epic 16 story 7: how a mention reads in a note. The text keeps plain
 * "@Full Name"; who it means travels as user ids. Pure: the composer and the
 * server read it the same way.
 */

export type Mentionable = { userId: string; name: string };

const WORD = /[\p{L}\p{N}_]/u;

/** Whether `body` has "@name" as written: not glued to a longer word on either side. */
export function mentionsName(body: string, name: string): boolean {
  const text = body.toLowerCase();
  const wanted = `@${name.toLowerCase()}`;
  for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) {
    const before = text[at - 1];
    const after = text[at + wanted.length];
    if (!(before && WORD.test(before)) && !(after && WORD.test(after))) return true;
  }
  return false;
}

/**
 * The ids to send with a note: everyone picked from the list whose "@name" is
 * still there, plus a name typed by hand when only one person has it.
 */
export function mentionedIds(body: string, people: readonly Mentionable[], picked: ReadonlySet<string>): string[] {
  const byName = new Map<string, Mentionable[]>();
  for (const p of people) {
    if (mentionsName(body, p.name)) byName.set(p.name.toLowerCase(), [...(byName.get(p.name.toLowerCase()) ?? []), p]);
  }
  return [...byName.values()].flatMap((same) => {
    const chosen = same.filter((p) => picked.has(p.userId));
    return (chosen.length ? chosen : same.slice(0, 1)).map((p) => p.userId);
  });
}

/** The "@..." being typed just before the caret, or null. */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0 || (at > 0 && !/[\s([{"'“‘-]/.test(before[at - 1]))) return null;
  const query = before.slice(at + 1);
  return query.length > 60 || query.includes("\n") || query.startsWith(" ") ? null : { start: at, query };
}

/** People whose name, or a later part of it, starts with the query. */
export function matchPeople(people: readonly Mentionable[], query: string): Mentionable[] {
  const q = query.toLowerCase();
  return people.filter((p) => {
    const name = p.name.toLowerCase();
    return name.startsWith(q) || name.split(/\s+/).some((_, i, parts) => parts.slice(i).join(" ").startsWith(q));
  });
}
