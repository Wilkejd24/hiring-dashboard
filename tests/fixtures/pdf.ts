/**
 * Builds small, valid PDFs for tests (story 2.5). Each page is either a text
 * page (a Helvetica text layer) or a "scanned" page with no text layer, as a
 * scan's page looks to a PDF text reader. Pure: no Node APIs.
 */

/** `padBytes` adds a comment of that many bytes to the page's content stream (a heavy page, as a scan's image would be). */
export type PdfPage = ({ text: string } | { scanned: true }) & { padBytes?: number };

const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

function contentFor(page: PdfPage): string {
  const pad = page.padBytes ? `%${"x".repeat(page.padBytes)}\n` : "";
  if (!("text" in page)) return `${pad}q 0.9 g 72 72 468 648 re f Q\n`; // a grey box: paint, but no text
  const lines = page.text.split("\n");
  const ops = lines.map((line, i) => `BT /F1 12 Tf 72 ${720 - i * 16} Td (${escape(line)}) Tj ET`);
  return `${pad}${ops.join("\n")}\n`;
}

/** A PDF whose pages are `pages`, in order. `padTo` appends a comment so the file reaches that many bytes. */
export function buildPdf(pages: PdfPage[], opts: { padTo?: number } = {}): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };
  const catalog = add(""); // filled below
  const pagesObj = add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const kids: number[] = [];
  for (const page of pages) {
    const content = contentFor(page);
    const stream = add(`<< /Length ${new TextEncoder().encode(content).byteLength} >>\nstream\n${content}endstream`);
    kids.push(
      add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${stream} 0 R >>`),
    );
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;

  const enc = new TextEncoder();
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(enc.encode(out).byteLength);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = enc.encode(out).byteLength;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = enc.encode(out);
  if (!opts.padTo || opts.padTo <= bytes.byteLength) return bytes;
  const padded = new Uint8Array(opts.padTo);
  padded.set(bytes);
  padded.fill(0x20, bytes.byteLength); // trailing spaces after %%EOF: still a valid PDF
  return padded;
}
