import { drawImage, PDFDocument, PDFRef, StandardFonts, rgb, degrees, type PDFEmbeddedPage, type PDFFont, type PDFPage } from "pdf-lib";
import { churchDate } from "../core/church-date";
import { handInTotals, many, type HandInReceipt, type HandInTrip } from "./hand-in-model";
import { formatMiles, formatRate } from "./mileage";
import { formatCents } from "./money";
import { shortPlace } from "./trip-model";

/**
 * The PDF of receipts and trips (story 21.4), laid out as the old app's packet and mileage report: a summary with own
 * money, church card and mileage apart, the trips as a table, then one receipt a page, PDF receipts as their own pages.
 *
 * A Worker has little memory, so the photos are never all held at once. The pages are laid out first with a number
 * kept for each photo; then the file is written out piece by piece, and each photo is read only when its turn comes
 * and let go straight after. The JPEG bytes go in as they are.
 */

export type PacketFile = {
  kind: "image" | "pdf";
  /** The bytes to print: the readable JPEG of a photo, or the PDF itself. Null when there is none. */
  load: (() => Promise<Uint8Array | null>) | null;
  sizeBytes: number;
};

export type PacketInput = {
  personName: string;
  receipts: (HandInReceipt & { files: PacketFile[] })[];
  trips: HandInTrip[];
  summary: boolean;
  order: "date" | "account";
  generatedAt?: Date;
  /** Story 21.11, for a PDF that must be whole: past this many bytes of files (a PDF receipt counts one and a half times) it throws PacketTooBigError and leaves nothing out: a file that cannot be printed throws PacketFileError. */
  mostBytes?: number;
  /** Story 21.11, while Finance is not in use: receipts have their own title, and nothing sends the reader to the portal, where the office can't look. */
  asBefore?: boolean;
};

export class PacketTooBigError extends Error {
  constructor() {
    super("receipt.packet_too_big");
    this.name = "PacketTooBigError";
  }
}

/** A receipt's file that has no page to print. `receipt` is its shop and day, for the person's own eyes: never logged. */
export class PacketFileError extends Error {
  constructor(readonly receipt: string) {
    super("receipt.packet_file_missing");
    this.name = "PacketFileError";
  }
}

/** PDF receipts are read into memory whole; past this many bytes in all, the rest are named but not included. */
export const PACKET_PDF_BYTES = 30 * 1024 * 1024;

export const PAGE_W = 612;
export const PAGE_H = 792;
export const MARGIN = 36;
export const RIGHT = PAGE_W - MARGIN;
export const WIDTH = PAGE_W - 2 * MARGIN;
export const FOOT = MARGIN + 24;
export const INK = rgb(0.19, 0.18, 0.18);
export const MUTED = rgb(0.42, 0.4, 0.38);
export const RULE = rgb(0.86, 0.84, 0.81);
export const FILL = rgb(0.96, 0.95, 0.93);

export const day = (iso: string | null) => (iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : "-");

/** Replaces what the built-in font cannot draw. */
export function safeText(font: PDFFont) {
  const map: Record<string, string> = { "→": "to", "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "…": "...", "•": "-" };
  const known = new Map<string, boolean>();
  const supported = (ch: string) => {
    let v = known.get(ch);
    if (v === undefined) {
      try {
        font.encodeText(ch);
        v = true;
      } catch {
        v = false;
      }
      known.set(ch, v);
    }
    return v;
  };
  return (s: string) =>
    Array.from(s.replace(/\s+/g, " ").replace(/[→‘’“”–—…•]/g, (c) => map[c]!))
      .map((ch) => (supported(ch) ? ch : "?"))
      .join("");
}

export function fit(text: string, font: PDFFont, size: number, max: number): string {
  if (font.widthOfTextAtSize(text, size) <= max) return text;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, size) > max) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
}

/** Width and height of a JPEG and its colour channels, from its frame header. */
export function jpegSize(b: Uint8Array): { width: number; height: number; channels: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i++;
      continue;
    }
    const length = (b[i + 2]! << 8) | b[i + 3]!;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = (b[i + 5]! << 8) | b[i + 6]!;
      const width = (b[i + 7]! << 8) | b[i + 8]!;
      const channels = b[i + 9]!;
      return width && height && (channels === 1 || channels === 3) ? { width, height, channels } : null;
    }
    i += 2 + length;
  }
  return null;
}

/** The file's own dates, to the day: the same things printed twice in a day are the same bytes, so an email tried again is the same email. */
export function sameDay(doc: PDFDocument, at: Date) {
  const date = new Date(`${churchDate(at)}T12:00:00Z`);
  doc.setCreationDate(date);
  doc.setModificationDate(date);
}

type Photo = { load: () => Promise<Uint8Array | null>; width: number; height: number; channels: number };
type Item = { kind: "photo"; photo: Photo } | { kind: "page"; page: PDFEmbeddedPage } | { kind: "missing"; note: string };

export async function buildPacket(input: PacketInput): Promise<ReadableStream<Uint8Array>> {
  const doc = await PDFDocument.create();
  const receiptsOnly = input.asBefore === true && !input.trips.length;
  const title = receiptsOnly ? "Receipts" : "Receipts and mileage";
  doc.setTitle(title);
  doc.setCreator("Staff portal");
  doc.setProducer("Staff portal");
  if (input.mostBytes !== undefined) sameDay(doc, input.generatedAt ?? new Date());
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = safeText(regular);
  const photos: { ref: PDFRef; photo: Photo }[] = [];
  const account = (r: HandInReceipt) => r.accounts.map((a) => `${a.number} ${a.name}${r.accounts.length > 1 ? ` (${formatCents(a.amountCents)})` : ""}`).join("  |  ") || "No account";
  const byDate = (a: { date: string | null }, b: { date: string | null }) => (a.date ?? "").localeCompare(b.date ?? "");
  const receipts = [...input.receipts].sort(input.order === "account" ? (a, b) => (a.accounts[0]?.number ?? "~").localeCompare(b.accounts[0]?.number ?? "~", "en-US", { numeric: true }) || byDate(a, b) : byDate);
  const trips = [...input.trips].sort(byDate);
  const totals = handInTotals(receipts, trips);
  const prepared = day(churchDate(input.generatedAt ?? new Date()));

  let page!: PDFPage;
  let y = 0;
  const text = (s: string, x: number, size = 10, font = regular, color = INK) => page.drawText(safe(s), { x, y, size, font, color });
  const right = (s: string, x: number, size = 10, font = regular, color = INK) => text(s, x - font.widthOfTextAtSize(safe(s), size), size, font, color);
  const rule = (at: number, thickness = 0.4, color = RULE) => page.drawLine({ start: { x: MARGIN, y: at }, end: { x: RIGHT, y: at }, thickness, color });
  const newPage = (title: string) => {
    page = doc.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN - 10;
    text(title.toUpperCase(), MARGIN, 8, bold, MUTED);
    rule(y - 6);
    y -= 34;
  };
  const room = (need: number, title: string, header?: () => void) => {
    if (y - need >= FOOT) return;
    newPage(title);
    header?.();
  };
  const tableHead = (cells: [string, number, boolean?][]) => () => {
    page.drawRectangle({ x: MARGIN, y: y - 6, width: WIDTH, height: 18, color: FILL });
    for (const [label, x, end] of cells) (end ? right : text)(label.toUpperCase(), x, 7, bold, MUTED);
    y -= 22;
  };

  if (input.summary) {
    newPage("Summary");
    text(title, MARGIN, 22, bold);
    y -= 18;
    text(`${input.personName}  |  prepared ${prepared}`, MARGIN, 11, regular, MUTED);
    y -= 28;
    const lines: [string, string][] = [
      ["Pay me back (receipts, own money)", formatCents(totals.ownCents)],
      ["Church card", formatCents(totals.cardCents)],
      ...(!receiptsOnly ? [[`Mileage (${many(totals.trips, "trip")}, ${formatMiles(totals.milesX100)} miles)`, formatCents(totals.mileageCents)] as [string, string]] : []),
    ];
    for (const [label, value] of lines) {
      text(label, MARGIN + 6, 11);
      right(value, RIGHT - 6, 11);
      rule(y - 6);
      y -= 20;
    }
    text("Total", MARGIN + 6, 13, bold);
    right(formatCents(totals.totalCents), RIGHT - 6, 13, bold);
    y -= 34;
    for (const [title, group] of [["Pay me back", receipts.filter((r) => r.paidBy === "own")], ["Church card", receipts.filter((r) => r.paidBy === "church_card")]] as const) {
      if (!group.length) continue;
      const head = tableHead([["Date", MARGIN + 6], [title, MARGIN + 76], ["Account", MARGIN + 260], ["Amount", RIGHT - 6, true]]);
      room(60, "Summary");
      head();
      for (const r of group) {
        room(17, "Summary", head);
        text(day(r.date), MARGIN + 6, 9);
        text(fit(safe(r.vendor || "Untitled"), regular, 9, 176), MARGIN + 76, 9);
        text(fit(safe(r.accounts.length > 1 ? `Split: ${r.accounts.map((a) => a.number).join(", ")}` : account(r)), regular, 9, 200), MARGIN + 260, 9);
        right(formatCents(r.cents), RIGHT - 6, 9);
        rule(y - 6);
        y -= 17;
      }
      y -= 12;
    }
  }

  if (trips.length) {
    const head = tableHead([["Date", MARGIN + 6], ["Trip", MARGIN + 70], ["Miles", RIGHT - 130, true], ["Rate", RIGHT - 70, true], ["Amount", RIGHT - 6, true]]);
    newPage("Mileage");
    text("Mileage", MARGIN, 18, bold);
    y -= 14;
    text(`${input.personName}`, MARGIN, 10, regular, MUTED);
    y -= 26;
    head();
    for (const t of trips) {
      const route = [t.from, t.to].filter(Boolean).map(shortPlace).join(" to ");
      room(28, "Mileage", head);
      text(day(t.date), MARGIN + 6, 9);
      text(fit(safe(route || t.purpose || "Trip"), regular, 9, 250), MARGIN + 70, 9);
      right(formatMiles(t.totalMiles), RIGHT - 130, 9);
      right(t.rate === null ? "no rate" : `$${formatRate(t.rate)}`, RIGHT - 70, 9);
      right(t.rate === null ? "-" : formatCents(Math.round((t.totalMiles * t.rate) / 10000)), RIGHT - 6, 9);
      const more = [route ? t.purpose : "", t.roundTrip ? "round trip" : ""].filter(Boolean).join(" - ");
      if (more) {
        y -= 11;
        text(fit(safe(more), regular, 8, 320), MARGIN + 70, 8, regular, MUTED);
      }
      rule(y - 6);
      y -= 17;
    }
    room(50, "Mileage");
    y -= 6;
    text(`Total: ${formatMiles(totals.milesX100)} miles`, MARGIN + 6, 12, bold);
    right(formatCents(totals.mileageCents), RIGHT - 6, 12, bold);
    y -= 14;
    text("Miles x rate for every trip, added exactly, then rounded to the cent once.", MARGIN + 6, 8, regular, MUTED);
  }

  let pdfBytes = 0;
  let fileBytes = 0;
  const holds = (n: number) => {
    fileBytes += n;
    if (input.mostBytes !== undefined && fileBytes > input.mostBytes) throw new PacketTooBigError();
  };
  const inPortal = input.asBefore ? "" : " Open it in the portal.";
  for (const r of receipts) {
    const items: Item[] = [];
    for (const f of r.files) {
      try {
        if (f.kind === "pdf") {
          pdfBytes += f.sizeBytes;
          // Held until the packet is written, so it takes more memory than a photo of its size.
          holds(f.sizeBytes * 1.5);
          if (pdfBytes > PACKET_PDF_BYTES) {
            items.push({ kind: "missing", note: `This PDF is too large to include here.${inPortal}` });
            continue;
          }
          const bytes = await f.load?.();
          if (!bytes) throw new Error("no file");
          const source = await PDFDocument.load(bytes, { updateMetadata: false });
          // pdf-lib embeds only when the file is written, where one bad page would lose the whole download. So blank
          // pages are left out, and the rest are tried on a throwaway document first.
          const indices = source.getPageIndices().filter((i) => source.getPage(i).node.Contents());
          if (!indices.length) throw new Error("no pages to show");
          const trial = await PDFDocument.create();
          await trial.embedPdf(source, indices);
          await trial.flush();
          for (const p of await doc.embedPdf(source, indices)) items.push({ kind: "page", page: p });
        } else {
          // Read for its size and let go; it is read again when its page is written.
          const bytes = await f.load?.();
          const size = bytes ? jpegSize(bytes) : null;
          if (size) holds(bytes!.byteLength);
          items.push(size ? { kind: "photo", photo: { load: f.load!, ...size } } : { kind: "missing", note: `This picture can't be shown here.${inPortal}` });
        }
      } catch (error) {
        if (error instanceof PacketTooBigError) throw error;
        items.push({ kind: "missing", note: `A receipt file could not be read.${inPortal}` });
      }
    }
    if (input.mostBytes !== undefined && items.some((i) => i.kind === "missing")) throw new PacketFileError([r.vendor || "Untitled", r.date ? day(r.date) : ""].filter(Boolean).join(", "));
    if (!items.length) items.push({ kind: "missing", note: "No picture attached." });

    items.forEach((item, i) => {
      newPage("Receipt");
      text(fit(safe(account(r)), bold, 16, WIDTH), MARGIN, 16, bold);
      y -= 22;
      text(fit(safe(`${r.vendor || "Untitled"}${items.length > 1 ? ` (page ${i + 1} of ${items.length})` : ""}`), bold, 13, WIDTH - 110), MARGIN, 13, bold);
      right(formatCents(r.cents), RIGHT, 13, bold);
      y -= 16;
      text(`${day(r.date)}  |  ${r.paidBy === "own" ? "Pay me back (own money)" : "Church card"}`, MARGIN, 10, regular, MUTED);
      y -= 14;
      if (r.purpose) {
        text(fit(safe(r.purpose), regular, 10, WIDTH), MARGIN, 10);
        y -= 14;
      }
      const top = y;
      const boxH = top - FOOT;
      if (item.kind === "missing") {
        y = top - 20;
        text(item.note, MARGIN, 11, regular, MUTED);
        return;
      }
      const source = item.kind === "photo" ? item.photo : item.page;
      const scale = Math.min(WIDTH / source.width, boxH / source.height);
      const width = source.width * scale;
      const height = source.height * scale;
      const x = MARGIN + (WIDTH - width) / 2;
      const bottom = FOOT + (boxH - height) / 2;
      if (item.kind === "page") page.drawPage(item.page, { x, y: bottom, width, height });
      else {
        const ref = doc.context.nextRef();
        const name = page.node.newXObject("Photo", ref);
        page.pushOperators(...drawImage(name, { x, y: bottom, width, height, rotate: degrees(0), xSkew: degrees(0), ySkew: degrees(0) }));
        photos.push({ ref, photo: item.photo });
      }
      page.drawRectangle({ x, y: bottom, width, height, borderColor: RULE, borderWidth: 0.5 });
    });
  }

  if (!doc.getPageCount()) {
    newPage("Summary");
    text("Nothing to show.", MARGIN, 11, regular, MUTED);
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    page = p;
    y = MARGIN - 6;
    text(`${input.personName}  |  prepared ${prepared}`, MARGIN, 8, regular, MUTED);
    right(`Page ${i + 1} of ${pages.length}`, RIGHT, 8, regular, MUTED);
  });

  await doc.flush();
  return streamOf(write(doc, photos));
}

/** The file, object by object: what pdf-lib holds, then each photo as it is read. */
async function* write(doc: PDFDocument, photos: { ref: PDFRef; photo: Photo }[]): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  const offsets = new Map<number, number>();
  let at = 0;
  const count = (chunk: Uint8Array) => {
    at += chunk.byteLength;
    return chunk;
  };
  yield count(new Uint8Array([...encoder.encode("%PDF-1.7\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    const head = encoder.encode(`${ref.objectNumber} 0 obj\n`);
    const tail = encoder.encode("\nendobj\n");
    const chunk = new Uint8Array(head.length + object.sizeInBytes() + tail.length);
    chunk.set(head);
    const written = object.copyBytesInto(chunk, head.length);
    chunk.set(tail, head.length + written);
    offsets.set(ref.objectNumber, at);
    yield count(chunk);
  }
  for (const { ref, photo } of photos) {
    // A photo gone since the pages were laid out fails the whole file, rather than sending one with a hole in it.
    const bytes = await photo.load();
    if (!bytes) throw new Error("receipt.packet_photo_missing");
    offsets.set(ref.objectNumber, at);
    yield count(
      encoder.encode(
        `${ref.objectNumber} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${photo.width} /Height ${photo.height} /ColorSpace ${photo.channels === 1 ? "/DeviceGray" : "/DeviceRGB"} /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.byteLength} >>\nstream\n`,
      ),
    );
    yield count(bytes);
    yield count(encoder.encode("\nendstream\nendobj\n"));
  }
  const size = Math.max(...offsets.keys()) + 1;
  const entry = (n: number) => (offsets.has(n) ? `${String(offsets.get(n)).padStart(10, "0")} 00000 n \n` : "0000000000 65535 f \n");
  const table = Array.from({ length: size }, (_, n) => entry(n)).join("");
  const { Root, Info } = doc.context.trailerInfo;
  yield encoder.encode(`xref\n0 ${size}\n${table}trailer\n<< /Size ${size} /Root ${Root} ${Info ? `/Info ${Info} ` : ""}>>\nstartxref\n${at}\n%%EOF\n`);
}

function streamOf(chunks: AsyncGenerator<Uint8Array>): ReadableStream<Uint8Array> {
  return new ReadableStream({
    async pull(controller) {
      const next = await chunks.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });
}

/**
 * The whole file as base64 for an email's attachment, in pieces that follow each other, or null when it is larger than
 * `most` bytes. Each piece is turned into text as it comes and let go, so the file is held once.
 */
export async function base64Within(stream: ReadableStream<Uint8Array>, most: number): Promise<string[] | null> {
  const reader = stream.getReader();
  const pieces: string[] = [];
  let total = 0;
  let left = new Uint8Array(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > most) {
      await reader.cancel();
      return null;
    }
    // Base64 is made of threes: what is over waits for the next piece.
    const need = left.byteLength ? Math.min(3 - left.byteLength, value.byteLength) : 0;
    const head = new Uint8Array(left.byteLength + need);
    head.set(left);
    head.set(value.subarray(0, need), left.byteLength);
    if (head.byteLength === 3 || !head.byteLength) {
      const whole = need + Math.floor((value.byteLength - need) / 3) * 3;
      pieces.push(text64(head), text64(value.subarray(need, whole)));
      left = value.slice(whole);
    } else left = head;
  }
  pieces.push(text64(left));
  return pieces;
}

const text64 = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString("base64");
