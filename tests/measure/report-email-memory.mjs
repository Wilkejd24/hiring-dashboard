/**
 * How much memory emailing a report takes (story 21.11), to choose EMAIL_PDF_BYTES in data/access/receipts-report-send.ts.
 *
 *   node tests/measure/report-email-memory.mjs [MB of PDF ...]
 *
 * Makes a photo of the size the app keeps (1200 x 1600, with a camera's grain), as the readable copy (JPEG quality 85,
 * all a PDF had before story 21.12) and as the print copy (quality 60, what it prints now), and, in workerd, the
 * runtime Cloudflare runs, builds the real packet from many of it, turns it into base64 and sends it with the real
 * adapter to a server on this machine. Nothing leaves it. For each size it sends as many of each photo as make that many
 * MB, then as many print copies as there were readable ones. The same again with receipts that are PDFs, which the packet
 * holds until it is written. The figure is how much the whole process grew at its highest, over the runtime at rest,
 * with garbage not collected yet: more than a Worker counts against its 128 MB. The portal itself holds about 70 MB
 * (its own server, after its pages were opened and garbage collected).
 */
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import workerd from "workerd";

const MB = 1024 * 1024;
const root = fileURLToPath(new URL("../..", import.meta.url));
const dir = await mkdtemp(path.join(tmpdir(), "report-email-"));

const grain = await sharp({ create: { width: 1200, height: 1600, channels: 3, background: "#d8d2c6", noise: { type: "gaussian", mean: 200, sigma: 14 } } }).blur(0.6).png().toBuffer();
const words = Array.from({ length: 34 }, (_, i) => `<text x="180" y="${120 + i * 42}" font-size="30" font-family="monospace">${i} Paper lantern ${(i * 37) % 90}.${10 + i}</text>`).join("");
const picture = sharp(grain).composite([{ input: Buffer.from(`<svg width="1200" height="1600">${words}</svg>`) }]);
const photo = await picture.clone().jpeg({ quality: 85 }).toBuffer();
const print = await picture.clone().jpeg({ quality: 60 }).toBuffer();
const page = await PDFDocument.create();
page.addPage([612, 792]).drawImage(await page.embedJpg(photo), { x: 0, y: 0, width: 594, height: 792 });
const scan = await page.save();
console.log(`One photo: readable ${Math.round(photo.length / 1024)} KB, print ${Math.round(print.length / 1024)} KB`);

let took = null;
const server = createServer((req, res) => {
  if (req.method === "GET") return res.end({ "/pdf": scan, "/print": print }[req.url] ?? photo);
  const parts = [];
  req.on("data", (d) => parts.push(d));
  req.on("end", () => {
    const message = JSON.parse(Buffer.concat(parts).toString("utf8"));
    const pdf = Buffer.from(message.attachments[0].content, "base64");
    took = { pdf: pdf.length, whole: pdf.subarray(0, 5).toString() === "%PDF-" && pdf.subarray(-6).toString().includes("%%EOF"), subject: message.subject, length: req.headers["content-length"], key: req.headers["idempotency-key"] };
    res.setHeader("content-type", "application/json").end('{"id":"re_1"}');
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const worker = `
import { buildPacket, base64Within } from "./data/receipts/packet";
import { sendToSeveral } from "./data/platform/email";
export default { async fetch(request) {
  const query = new URL(request.url).searchParams;
  const [count, kind] = [Number(query.get("count")), query.get("kind")];
  const receipts = Array.from({ length: count }, (_, i) => ({ id: String(i), vendor: "Paper Lantern Supply", date: "2026-12-08", cents: 4210, paidBy: "own", accounts: [], purpose: "", problem: "account", note: null,
    files: [{ kind: kind === "pdf" ? "pdf" : "image", sizeBytes: 0, load: async () => new Uint8Array(await (await fetch("${origin}/" + kind)).arrayBuffer()) }] }));
  const base64 = await base64Within(await buildPacket({ personName: "Sam Kościół", receipts, trips: [], summary: true, order: "date", generatedAt: new Date() }), ${1000 * MB});
  await sendToSeveral({ to: ["office@example.org"], cc: ["sam@example.org"], subject: "Expense report from Sam Kościół", text: "x", html: "<p>x</p>", idempotencyKey: "k", attachments: [{ filename: "r.pdf", contentType: "application/pdf", base64 }], timeoutMs: 30_000 });
  return new Response();
} };`;
const bundle = await build({
  stdin: { contents: worker, resolveDir: root, loader: "ts" }, bundle: true, write: false, format: "esm", platform: "neutral", mainFields: ["module", "main"], conditions: ["workerd", "import"],
  external: ["node:*", "@react-email/render"], alias: { "@": root }, logLevel: "error",
});

await writeFile(path.join(dir, "worker.mjs"), bundle.outputFiles[0].text);
await writeFile(path.join(dir, "config.capnp"), `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [(name = "main", worker = .main), (name = "internet", network = (allow = ["public", "private"]))],
  sockets = [(name = "http", http = (), service = "main")]
);
const main :Workerd.Worker = (
  modules = [(name = "main", esModule = embed "worker.mjs")],
  compatibilityDate = "2026-04-01",
  compatibilityFlags = ["nodejs_compat"],
  bindings = [(name = "RESEND_API_KEY", text = "re_dummy"), (name = "EMAIL_FROM", text = "Portal <test@example.org>"), (name = "RESEND_BASE_URL", text = "${origin}")]
);`);

async function start() {
  const child = spawn(workerd.default ?? workerd, ["serve", "config.capnp", "--socket-addr=http=127.0.0.1:0", "--control-fd=3"], { cwd: dir, env: {}, stdio: ["ignore", "inherit", "inherit", "pipe"] });
  const port = await new Promise((resolve, reject) => {
    child.stdio[3].on("data", (d) => {
      const listening = d.toString().match(/"port":(\d+)/);
      if (listening) resolve(listening[1]);
    });
    child.on("exit", (code) => reject(new Error(`workerd stopped (${code})`)));
  });
  return { child, port };
}
const status = async (pid, field) => Number((await readFile(`/proc/${pid}/status`, "utf8")).match(new RegExp(`${field}:\\s+(\\d+)`))[1]) / 1024;
try {
  const sizes = process.argv.slice(2).map(Number);
  for (const mb of sizes.length ? sizes : [5, 10, 15]) {
    const fill = (bytes) => Math.round((mb * MB) / bytes.length);
    // Before: the readable copies that fill it. After: the same receipts as print copies, then print copies that fill it.
    for (const [kind, count, what] of [["image", fill(photo), "readable photos"], ["print", fill(photo), "print photos"], ["print", fill(print), "print photos"], ["pdf", fill(photo), "PDF receipts"]]) {
      const { child, port } = await start();
      const send = async (count) => {
        const res = await fetch(`http://127.0.0.1:${port}/?kind=${kind}&count=${count}`);
        if (!res.ok) throw new Error(await res.text());
      };
      await send(1);
      const before = await status(child.pid, "VmRSS");
      await send(count);
      console.log(`${count} ${what}, PDF ${(took.pdf / MB).toFixed(1)} MB: grew by ${((await status(child.pid, "VmHWM")) - before).toFixed(0)} MB. Arrived whole: ${took.whole && took.subject.endsWith("Kościół") && took.key === "k" && took.length !== undefined}`);
      child.removeAllListeners("exit").kill();
    }
  }
} finally {
  server.close();
  await rm(dir, { recursive: true, force: true });
}
