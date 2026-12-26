/**
 * Indeed application pages become their visible text (AD-23, E02-REQ-67).
 * Pure: no DOM, no headless browser, no platform API, so it runs the same on
 * Workers, in Node and on Google Cloud. The result is stored as `text/plain`
 * and never served back as HTML.
 */

/** Elements dropped with everything inside them. */
const DROPPED = ["script", "style", "head", "noscript", "template"] as const;

/** Tags that start a new line of visible text. */
const BLOCK = /^(p|div|br|li|tr|h[1-6])$/i;
/** Of those, the ones whose closing tag also ends the line (so paragraphs get a blank line between them, list items do not). */
const BLOCK_CLOSE = /^(p|div|h[1-6])$/i;
/** Table cells: a space between them, as a browser shows. */
const CELL = /^(td|th)$/i;

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ensp: " ",
  emsp: " ",
  thinsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  sbquo: "‚",
  ldquo: "“",
  rdquo: "”",
  bdquo: "„",
  hellip: "…",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  deg: "°",
  times: "×",
  divide: "÷",
  euro: "€",
  pound: "£",
  cent: "¢",
  yen: "¥",
  sect: "§",
  para: "¶",
  laquo: "«",
  raquo: "»",
  iexcl: "¡",
  iquest: "¿",
  shy: "",
  zwnj: "",
  zwj: "",
  aacute: "á",
  eacute: "é",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  Aacute: "Á",
  Eacute: "É",
  Iacute: "Í",
  Oacute: "Ó",
  Uacute: "Ú",
  agrave: "à",
  egrave: "è",
  ograve: "ò",
  acirc: "â",
  ecirc: "ê",
  ocirc: "ô",
  auml: "ä",
  euml: "ë",
  iuml: "ï",
  ouml: "ö",
  uuml: "ü",
  Auml: "Ä",
  Ouml: "Ö",
  Uuml: "Ü",
  ntilde: "ñ",
  Ntilde: "Ñ",
  ccedil: "ç",
  Ccedil: "Ç",
  szlig: "ß",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "�";
      return String.fromCodePoint(code);
    }
    if (Object.hasOwn(NAMED, body)) return NAMED[body];
    const lower = body.toLowerCase();
    return Object.hasOwn(NAMED, lower) ? NAMED[lower] : whole;
  });
}

/** Removes `<name …>…</name>` (case-insensitive), including an unclosed one to the end (an unclosed `head` to the next `<body`). */
function dropElement(html: string, name: string): string {
  const open = new RegExp(`<${name}(?=[\\s>/])[^>]*>`, "gi");
  const close = new RegExp(`</${name}\\s*>`, "gi");
  let out = "";
  let at = 0;
  // No element opens after the last ">", and a close not found once is not looked for again.
  const last = html.lastIndexOf(">") + 1;
  const tail = html.slice(last);
  html = html.slice(0, last);
  let unclosed = false;
  let bodyless = false;
  for (;;) {
    open.lastIndex = at;
    const start = open.exec(html);
    if (!start) return out + html.slice(at) + tail;
    out += html.slice(at, start.index);
    const from = start.index + start[0].length;
    close.lastIndex = from;
    const end = unclosed ? null : close.exec(html);
    if (!end) {
      // `<head>` may legally go unclosed: it ends where `<body` starts, or, with no body, nothing is dropped.
      if (name !== "head") return out;
      unclosed = true;
      const body: RegExpExecArray | null = bodyless ? null : /<body(?=[\s>\/])/i.exec(html.slice(from));
      bodyless = !body;
      at = body ? from + body.index : from;
      continue;
    }
    at = end.index + end[0].length;
  }
}

/**
 * AD-23: decodes UTF-8 (invalid bytes become U+FFFD), drops `script`, `style`,
 * `head`, `noscript` and `template` with their content, drops comments and
 * every other tag, turns block tags into line breaks, decodes entities,
 * collapses spaces within a line and keeps at most one blank line between
 * lines. An empty result means the page has no visible text.
 */
export function htmlToText(html: string | Uint8Array): string {
  let text = typeof html === "string" ? html : new TextDecoder("utf-8").decode(html);
  text = text.replace(/<!--[\s\S]*?(-->|$)/g, "");
  text = text.replace(/<!\[CDATA\[[\s\S]*?(\]\]>|$)/gi, "");
  for (const name of DROPPED) text = dropElement(text, name);
  // Line breaks in the source are spaces in HTML; block tags make the lines.
  text = text.replace(/[\r\n\t\f]+/g, " ");
  // Text after the last ">" holds no whole tag.
  const last = text.lastIndexOf(">") + 1;
  const tail = text.slice(last);
  text = text.slice(0, last).replace(/<(\/?)([a-z][a-z0-9-]*)\b[^>]*>|<![^>]*>|<\?[^>]*>/gi, (_tag, slash: string | undefined, name: string | undefined) =>
    name && (slash ? BLOCK_CLOSE : BLOCK).test(name) ? "\n" : name && CELL.test(name) ? " " : "",
  );
  text = decodeEntities(text + tail);
  const lines = text.split("\n").map((line) => line.replace(/[  \t\f\v -   　]+/g, " ").trim());
  const kept: string[] = [];
  for (const line of lines) {
    if (line === "" && (kept.length === 0 || kept[kept.length - 1] === "")) continue;
    kept.push(line);
  }
  while (kept.length && kept[kept.length - 1] === "") kept.pop();
  return kept.join("\n");
}
