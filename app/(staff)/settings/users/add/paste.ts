import { emailError, normalizeEmail } from "@/data/core/email-format";

export type PastedPerson = { name: string; email: string };

const EMAIL = /[^\s<>,;"()]+@[^\s<>,;"()]+/;

/**
 * People out of a pasted list, one on each line: "Name, email", "Name <email>", a row copied from a sheet, or an email
 * alone. A line without an email is given back in `unread`, not guessed at; a heading row is among those.
 */
export function readPasted(text: string): { people: PastedPerson[]; unread: string[] } {
  const people: PastedPerson[] = [];
  const unread: string[] = [];
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const found = line.match(EMAIL)?.[0];
    if (!found || emailError(found, true) !== null) {
      unread.push(line);
      continue;
    }
    const email = normalizeEmail(found);
    const name = line.replace(found, " ").replace(/[<>",;()\t]+/g, " ").replace(/\s+/g, " ").trim();
    if (!people.some((p) => p.email === email)) people.push({ name, email });
  }
  return { people, unread };
}
