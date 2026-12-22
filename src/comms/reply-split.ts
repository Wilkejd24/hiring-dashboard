/**
 * Splits a received plain-text reply into what the person newly wrote and the earlier email their mail app put
 * under it. Used when a reply is shown; the stored body stays whole. Pure, and client code uses it too.
 *
 * Hiding something the person wrote is worse than showing too much, so it folds only what clearly is earlier mail:
 * an answer typed between or below "> " lines stays visible, and if nothing would be left the whole text shows.
 * The text is untrusted and long, so it is read line by line, with every pattern run on a short line only.
 */

export type SplitReply = { reply: string; quoted: string };

/** A line that introduces or heads a quote is never longer than this. */
const MARKER_MAX = 400;
/** `replyText` puts this after a long email, so it may follow a quote. */
const CUT_OFF = "[Cut off here:";

const isQuoted = (line: string) => line.startsWith(">");
const isSignature = (line: string) =>
  line.length <= 80 && /^(sent (from|via) (my |yahoo mail|outlook|mail for )[^.!?]*|get outlook for (ios|android)( <[^<>]*>)?)$/i.test(line);

/** "On <date>, <name> <address> wrote:" on one line or wrapped over three: the last line of it, or -1. */
function attributionEnd(lines: string[], start: number): number {
  if (!/^(-{2,} ?)?On /.test(lines[start])) return -1;
  let joined = "";
  for (let i = start; i < start + 3 && i < lines.length; i++) {
    const line = lines[i];
    if (line === "" || isQuoted(line) || joined.length + line.length > MARKER_MAX) return -1;
    joined += `${line} `;
    if (!line.endsWith("wrote:")) continue;
    // A date, and a time, year or address: "On page 2 she wrote:" is the person's own sentence.
    return /\d/.test(joined) && /@|\d:\d\d|\b(19|20)\d\d\b|\b\d{1,2}\/\d{1,2}\/\d\d\b/.test(joined) ? i : -1;
  }
  return -1;
}

/** Outlook's (and old Yahoo's) "From: / Sent: / To: / Subject:" block, starting at this line. */
function isHeaderBlock(lines: string[], start: number): boolean {
  const name = (line: string) => (line.length <= MARKER_MAX ? /^\*?(From|Sent|Date|To|Subject):/.exec(line)?.[1] : undefined);
  if (name(lines[start]) !== "From") return false;
  const found = new Set(lines.slice(start + 1, start + 8).map(name));
  return (found.has("Sent") || found.has("Date")) && found.has("To") && found.has("Subject");
}

/** The nearest line above with something on it, or -1. */
function above(lines: string[], start: number): number {
  let i = start - 1;
  while (i >= 0 && lines[i] === "") i--;
  return i;
}

/** The line the earlier email starts on, or `lines.length`. */
function quoteStart(lines: string[]): number {
  // `tail[i]`: from line i on there is nothing but quoted, blank and signature lines.
  const tail = new Array<boolean>(lines.length + 1);
  tail[lines.length] = true;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    tail[i] = tail[i + 1] && (line === "" || isQuoted(line) || isSignature(line) || line.startsWith(CUT_OFF));
  }
  // The first non-blank line after each line.
  const next = new Array<number>(lines.length);
  for (let i = lines.length - 1, seen = lines.length; i >= 0; i--) {
    next[i] = seen;
    if (lines[i] !== "") seen = i;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length <= MARKER_MAX && /^-{2,} ?Original Message ?-{2,}$/i.test(line)) return i;
    if (isHeaderBlock(lines, i)) {
      const before = above(lines, i);
      // Something they chose to forward is theirs to show.
      if (before >= 0 && /forwarded message/i.test(lines[before].slice(0, MARKER_MAX))) continue;
      return before >= 0 && /^_{5,}$/.test(lines[before].slice(0, MARKER_MAX)) ? before : i;
    }
    const end = attributionEnd(lines, i);
    if (end >= 0) {
      // Followed by "> " lines, it folds only if the quote runs to the end; followed by unmarked text (Outlook,
      // HTML-only mail), everything below is the earlier email.
      const after = next[end];
      if (after < lines.length && (!isQuoted(lines[after]) || tail[after])) return i;
    }
    if (isQuoted(line) && tail[i]) return i;
  }
  return lines.length;
}

export function splitReply(body: string): SplitReply {
  const raw = body.split("\n");
  const lines = raw.map((line) => line.trim());
  let cut = quoteStart(lines);
  // "Sent from my iPhone" and the blank lines around it go with the folded part.
  while (cut > 0 && (lines[cut - 1] === "" || isSignature(lines[cut - 1]))) cut--;
  const reply = raw.slice(0, cut).join("\n").trim();
  const quoted = raw.slice(cut).join("\n").trim();
  return reply === "" ? { reply: body, quoted: "" } : { reply, quoted };
}
