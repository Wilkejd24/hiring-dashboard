/**
 * Which files the hiring dashboard keeps (E02-REQ-20, AD-16). One rule set for
 * the browser's pre-check and the server's check, so they never disagree.
 * Pure: no database, no Node APIs, safe in client components.
 */

/** 25 MiB: the most a document may weigh. */
export const MAX_DOCUMENT_BYTES = 26_214_400;

/** The longest file name kept (characters). */
export const MAX_FILE_NAME = 255;

/** Every media type a stored document may have; the database checks the same list. */
export const documentMediaTypes = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "text/plain",
  "image/jpeg",
  "image/png",
  "application/vnd.oasis.opendocument.text",
] as const;
export type DocumentMediaType = (typeof documentMediaTypes)[number];

const BY_EXTENSION: Record<string, DocumentMediaType> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  txt: "text/plain",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  odt: "application/vnd.oasis.opendocument.text",
};

/** For `<input type="file" accept>`. */
export const DOCUMENT_ACCEPT = ".pdf,.docx,.doc,.odt,.txt,.jpg,.jpeg,.png";

/** The hint under every file field (E02-UX-40). */
export const DOCUMENT_HINT = "PDF, Word, OpenDocument, text, JPEG or PNG · up to 25 MB each";

export type DocumentRefusal = "empty" | "too_large" | "type" | "content" | "name";

export type DocumentCheck =
  | { ok: true; mediaType: DocumentMediaType; fileName: string }
  | { ok: false; reason: DocumentRefusal; message: string };

const TYPE_MESSAGE = "Not a PDF, Word, OpenDocument, text, JPEG or PNG file.";

const KIND_LABEL: Record<DocumentMediaType, string> = {
  "application/pdf": "a PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "a Word file",
  "application/msword": "a Word file",
  "text/plain": "a plain-text file",
  "image/jpeg": "a JPEG image",
  "image/png": "a PNG image",
  "application/vnd.oasis.opendocument.text": "an OpenDocument text file",
};

/** "Resume.pdf" with any folder path and control characters taken off. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  return base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** The media type a document is served with. Text gets its charset. */
export function contentTypeFor(mediaType: DocumentMediaType): string {
  return mediaType === "text/plain" ? "text/plain; charset=utf-8" : mediaType;
}

/** A `.docx`: drawn in the browser (components/files/word). `.doc` and `.odt` are not shown. */
export function isWordPreview(mediaType: string): boolean {
  return mediaType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
}

/** True for the types the viewer shows in the page (E02-REQ-18). */
export function isPreviewable(mediaType: string): boolean {
  return mediaType === "application/pdf" || mediaType === "image/jpeg" || mediaType === "image/png" || isWordPreview(mediaType);
}

/**
 * False for the types whose text is never read for search (E02-REQ-45,
 * E02-REQ-68): `.doc` and `.odt`. The profile marks them "Not searchable".
 * Images are not searchable either, but story 2.5 decides that per file.
 */
export function isSearchableType(mediaType: string): boolean {
  return mediaType !== "application/msword" && mediaType !== "application/vnd.oasis.opendocument.text";
}

/** The browser's pre-check: name and size only, so a 60 MB file is refused without uploading. */
export function acceptsByName(name: string, size: number): DocumentCheck {
  const fileName = cleanFileName(name);
  if (!fileName) return { ok: false, reason: "name", message: "The file has no name." };
  if (fileName.length > MAX_FILE_NAME) return { ok: false, reason: "name", message: "The file name is too long." };
  // Size first: a 60 MB video is refused "with the limit named" (E02-UJ-3).
  if (size > MAX_DOCUMENT_BYTES) return { ok: false, reason: "too_large", message: "Larger than the 25 MB limit." };
  const mediaType = BY_EXTENSION[extensionOf(fileName)];
  if (!mediaType) return { ok: false, reason: "type", message: TYPE_MESSAGE };
  if (size <= 0) return { ok: false, reason: "empty", message: "The file is empty." };
  return { ok: true, mediaType, fileName };
}

const startsWith = (bytes: Uint8Array, prefix: readonly number[]) =>
  bytes.length >= prefix.length && prefix.every((b, i) => bytes[i] === b);

const MAGIC: Record<Exclude<DocumentMediaType, "text/plain">, readonly number[]> = {
  "application/pdf": [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [0x50, 0x4b, 0x03, 0x04], // PK zip
  "application/msword": [0xd0, 0xcf, 0x11, 0xe0], // OLE2 compound file
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47],
  // PK zip, like .docx; the ODF `mimetype` entry is not checked (not every writer puts it first).
  "application/vnd.oasis.opendocument.text": [0x50, 0x4b, 0x03, 0x04],
};

function isUtf8Text(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/**
 * The server's check (E02-REQ-20, AD-16): name, size, and the type by
 * extension and first bytes. `bytes` is the file's content: its first bytes
 * decide binary types; a `.txt` file must be valid UTF-8 throughout with no
 * NUL byte, so pass the whole file.
 */
export function checkDocumentFile(name: string, size: number, bytes: Uint8Array): DocumentCheck {
  const byName = acceptsByName(name, size);
  if (!byName.ok) return byName;
  const { mediaType } = byName;
  const matches = mediaType === "text/plain" ? isUtf8Text(bytes) : startsWith(bytes, MAGIC[mediaType]);
  if (!matches) {
    return { ok: false, reason: "content", message: `The file isn't really ${KIND_LABEL[mediaType]}.` };
  }
  return byName;
}

/** "210 KB", "1.4 MB" (E02-UX-38). */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * E04-REQ-06 (story 4.1): what the public application form takes for a resume
 * or cover letter: PDF, Word (`.docx`, `.doc`) or OpenDocument text, up to
 * 10 MB (10,485,760 bytes). Checked by name and size in the browser and again
 * by extension and first bytes (`checkDocumentFile`) on the server.
 */
export const APPLICATION_FILE_MAX_BYTES = 10_485_760;
export const APPLICATION_FILE_ACCEPT = ".pdf,.docx,.doc,.odt";
export const APPLICATION_FILE_HINT = "PDF or Word · up to 10 MB";

const APPLICATION_FILE_TYPES: ReadonlySet<DocumentMediaType> = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/vnd.oasis.opendocument.text",
]);

const APPLICATION_TYPE_MESSAGE = "isn't a PDF or Word file.";

/** The message for a refused application file, naming the file (shown to the applicant only, never logged). */
function applicationRefusal(fileName: string, check: Extract<DocumentCheck, { ok: false }>): Extract<DocumentCheck, { ok: false }> {
  const name = cleanFileName(fileName) || "The file";
  const quoted = name === "The file" ? name : `"${name}"`;
  switch (check.reason) {
    case "too_large":
      return { ...check, message: `${quoted} is larger than the 10 MB limit.` };
    case "type":
    case "content":
      return { ...check, message: `${quoted} ${APPLICATION_TYPE_MESSAGE}` };
    case "empty":
      return { ...check, message: `${quoted} is empty.` };
    default:
      return check;
  }
}

function narrowToApplication(fileName: string, size: number, check: DocumentCheck): DocumentCheck {
  if (!check.ok) return applicationRefusal(fileName, check);
  if (size > APPLICATION_FILE_MAX_BYTES) return applicationRefusal(fileName, { ok: false, reason: "too_large", message: "" });
  if (!APPLICATION_FILE_TYPES.has(check.mediaType)) return applicationRefusal(fileName, { ok: false, reason: "type", message: "" });
  return check;
}

/** The browser's pre-check for the application form: name and size only. */
export function acceptsApplicationFileByName(name: string, size: number): DocumentCheck {
  if (size > APPLICATION_FILE_MAX_BYTES && cleanFileName(name)) {
    return applicationRefusal(name, { ok: false, reason: "too_large", message: "" });
  }
  return narrowToApplication(name, size, acceptsByName(name, size));
}

/** The server's check for the application form: the document rules, then PDF or Word only, 10 MB. */
export function checkApplicationFile(name: string, size: number, bytes: Uint8Array): DocumentCheck {
  if (size > APPLICATION_FILE_MAX_BYTES && cleanFileName(name)) {
    return applicationRefusal(name, { ok: false, reason: "too_large", message: "" });
  }
  return narrowToApplication(name, size, checkDocumentFile(name, size, bytes));
}

/**
 * E04-REQ-34 (story 4.4): what an assessment result file may be: PDF, JPEG
 * or PNG, up to 10 MB. Checked by name and size in the browser and again by
 * extension and first bytes on the server. Messages name the file (shown to
 * the applicant only, never logged).
 */
export const RESULT_FILE_MAX_BYTES = APPLICATION_FILE_MAX_BYTES;
export const RESULT_FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png";
export const RESULT_FILE_HINT = "PDF, JPEG or PNG · up to 10 MB";

const RESULT_FILE_TYPES: ReadonlySet<DocumentMediaType> = new Set(["application/pdf", "image/jpeg", "image/png"]);

function resultRefusal(fileName: string, check: Extract<DocumentCheck, { ok: false }>): Extract<DocumentCheck, { ok: false }> {
  const name = cleanFileName(fileName) || "The file";
  const quoted = name === "The file" ? name : `"${name}"`;
  switch (check.reason) {
    case "too_large":
      return { ...check, message: `${quoted} is larger than the 10 MB limit.` };
    case "type":
    case "content":
      return { ...check, message: `${quoted} isn't a PDF, JPEG or PNG file.` };
    case "empty":
      return { ...check, message: `${quoted} is empty.` };
    default:
      return check;
  }
}

function narrowToResult(fileName: string, size: number, check: DocumentCheck): DocumentCheck {
  if (!check.ok) return resultRefusal(fileName, check);
  if (size > RESULT_FILE_MAX_BYTES) return resultRefusal(fileName, { ok: false, reason: "too_large", message: "" });
  if (!RESULT_FILE_TYPES.has(check.mediaType)) return resultRefusal(fileName, { ok: false, reason: "type", message: "" });
  return check;
}

/** The browser's pre-check for a result file: name and size only. */
export function acceptsResultFileByName(name: string, size: number): DocumentCheck {
  if (size > RESULT_FILE_MAX_BYTES && cleanFileName(name)) return resultRefusal(name, { ok: false, reason: "too_large", message: "" });
  return narrowToResult(name, size, acceptsByName(name, size));
}

/** The server's check for a result file: the document rules, then PDF, JPEG or PNG only, 10 MB. */
export function checkResultFile(name: string, size: number, bytes: Uint8Array): DocumentCheck {
  if (size > RESULT_FILE_MAX_BYTES && cleanFileName(name)) return resultRefusal(name, { ok: false, reason: "too_large", message: "" });
  return narrowToResult(name, size, checkDocumentFile(name, size, bytes));
}
