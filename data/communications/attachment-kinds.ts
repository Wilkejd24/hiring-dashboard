import { sniffPictureOrPdf } from "@/data/core/file-kind";

/**
 * Story 22.13: which files a request takes, decided from their first bytes. Office files and ZIP share one signature,
 * so there the ending of the name decides among them. No server imports: the browser uses it too.
 */

/** `print`: the file to print (story 22.16), apart so a design in the same request does not take it for one to use. */
export const SPOTS = ["inspiration", "extra", "print"] as const;
export type Spot = (typeof SPOTS)[number];

type Kind = { ending: string; type: string; also?: string[]; spots: readonly Spot[] };
const BOTH = SPOTS;
/** The files to work with, and to print. */
const EXTRA: readonly Spot[] = ["extra", "print"];
const OFFICE = "application/vnd.openxmlformats-officedocument";

const KINDS = {
  jpeg: { ending: "jpg", also: ["jpeg"], type: "image/jpeg", spots: BOTH },
  png: { ending: "png", type: "image/png", spots: BOTH },
  heic: { ending: "heic", also: ["heif"], type: "image/heic", spots: BOTH },
  webp: { ending: "webp", type: "image/webp", spots: BOTH },
  gif: { ending: "gif", type: "image/gif", spots: BOTH },
  pdf: { ending: "pdf", type: "application/pdf", spots: BOTH },
  doc: { ending: "doc", type: "application/msword", spots: BOTH },
  docx: { ending: "docx", type: `${OFFICE}.wordprocessingml.document`, spots: BOTH },
  ppt: { ending: "ppt", type: "application/vnd.ms-powerpoint", spots: EXTRA },
  pptx: { ending: "pptx", type: `${OFFICE}.presentationml.presentation`, spots: EXTRA },
  xls: { ending: "xls", type: "application/vnd.ms-excel", spots: EXTRA },
  xlsx: { ending: "xlsx", type: `${OFFICE}.spreadsheetml.sheet`, spots: EXTRA },
  ai: { ending: "ai", type: "application/illustrator", spots: EXTRA },
  psd: { ending: "psd", type: "image/vnd.adobe.photoshop", spots: EXTRA },
  indd: { ending: "indd", type: "application/x-indesign", spots: EXTRA },
  eps: { ending: "eps", type: "application/postscript", spots: EXTRA },
  svg: { ending: "svg", type: "image/svg+xml", spots: EXTRA },
  zip: { ending: "zip", type: "application/zip", spots: EXTRA },
} satisfies Record<string, Kind>;

export type FileKind = keyof typeof KINDS;

/** How much of a file is looked at. */
export const SNIFF_BYTES = 4096;

const starts = (bytes: Uint8Array, signature: number[]) => signature.every((b, i) => bytes[i] === b);
const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
const endingOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase() ?? "";

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const INDD = [0x06, 0x06, 0xed, 0xf5, 0xd8, 0x1d, 0x46, 0xe5, 0xbd, 0x31, 0xef, 0xe7, 0xfe, 0x74, 0xb7, 0x1d];

/** Text that opens as XML and holds an `<svg` element near its start. It is only ever sent as a download. */
function isSvg(bytes: Uint8Array) {
  const head = new TextDecoder().decode(bytes.subarray(0, SNIFF_BYTES)).replace(/^\uFEFF/, "").trimStart();
  return head.startsWith("<") && /<svg[\s>/]/i.test(head);
}

/** What the file is; null for anything a request does not take. */
export function sniffAttachment(bytes: Uint8Array, name: string): FileKind | null {
  const ending = endingOf(name);
  const common = sniffPictureOrPdf(bytes);
  // An Illustrator file usually starts like a PDF.
  if (common === "application/pdf") return ending === "ai" ? "ai" : "pdf";
  if (common) return common === "image/jpeg" ? "jpeg" : common === "image/png" ? "png" : "heic";
  if (bytes.length < 6) return null;
  if (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a") return "gif";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "webp";
  if (starts(bytes, [0x50, 0x4b, 0x03, 0x04])) return ending === "docx" || ending === "pptx" || ending === "xlsx" ? ending : ending === "zip" ? "zip" : null;
  if (starts(bytes, OLE)) return ending === "doc" || ending === "ppt" || ending === "xls" ? ending : null;
  if (ascii(bytes, 0, 4) === "8BPS") return "psd";
  if (starts(bytes, INDD)) return "indd";
  if (ascii(bytes, 0, 4) === "%!PS") return ending === "ai" ? "ai" : "eps";
  if (starts(bytes, [0xc5, 0xd0, 0xd3, 0xc6])) return "eps";
  return isSvg(bytes) ? "svg" : null;
}

export const takes = (spot: Spot, kind: FileKind) => (KINDS[kind].spots as readonly Spot[]).includes(spot);

export const mediaTypeOf = (kind: FileKind) => KINDS[kind].type;

/** Pictures: the ones that may have a small one beside them. */
export const isPicture = (mediaType: string) => /^image\/(jpeg|png|heic|webp|gif)$/.test(mediaType);

/** The only files a browser may show in place: pictures it can draw, and PDFs. Never SVG, never HEIC. */
export const opensInPlace = (mediaType: string) => /^(image\/(jpeg|png|webp|gif)|application\/pdf)$/.test(mediaType);

/** For the file picker: a hint only, the bytes decide. */
export const acceptFor = (spot: Spot) =>
  [...(spot === "inspiration" ? ["image/*"] : []), ...Object.values(KINDS as Record<string, Kind>).filter((k) => k.spots.includes(spot)).flatMap((k) => [k.ending, ...(k.also ?? [])].map((e) => `.${e}`))].join(",");

const NAME_MAX = 150;

/**
 * The name a file came with, fit to keep: no path, no control or direction characters, not too long. Its ending is made
 * to match what the file is, so a saved copy never opens as something else.
 */
export function keptName(name: string, kind: FileKind): string {
  const { ending, also = [] }: Kind = KINDS[kind];
  let safe = name.normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "").replace(/^.*[/\\]/, "").replace(/^[\s.]+|[\s.]+$/g, "");
  if (!safe) safe = `file.${ending}`;
  if (![ending, ...also].includes(endingOf(safe))) safe = `${safe}.${ending}`;
  const chars = [...safe];
  if (chars.length <= NAME_MAX) return safe;
  const tail = [...safe.slice(safe.lastIndexOf("."))];
  return chars.slice(0, NAME_MAX - tail.length).join("") + tail.join("");
}
