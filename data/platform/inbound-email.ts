/**
 * Reads mail the email service received for the dashboard (Epic 16, story 3). Uses its own key,
 * RESEND_INBOUND_API_KEY, for these two reads and nothing else. The key and the download addresses are never logged.
 */

export type ReceivedAttachment = {
  fileName: string;
  contentType: string;
  /** Shown inside the message (a signature logo, a pasted photo) rather than attached to it. */
  inline: boolean;
  sizeBytes: number;
  downloadUrl: string;
};

export type ReceivedEmail = {
  text: string;
  html: string;
  /** Header names lower-cased. */
  headers: Record<string, string>;
  attachments: ReceivedAttachment[];
};

export interface InboundMail {
  get(emailId: string): Promise<ReceivedEmail>;
  /** The attachment's bytes, or null when it is larger than `maxBytes`. */
  download(attachment: ReceivedAttachment, maxBytes: number): Promise<Uint8Array | null>;
}

const API = "https://api.resend.com/emails/receiving";

async function read(path: string): Promise<unknown> {
  const key = process.env.RESEND_INBOUND_API_KEY;
  if (!key) throw new Error("The inbound mail key is not set");
  const answer = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${key}` } });
  // The status only: the service's error text can hold addresses.
  if (!answer.ok) throw new Error(`The email service did not give the received mail (${answer.status}).`);
  return answer.json();
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

function headersOf(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof raw !== "object" || raw === null) return out;
  for (const [name, value] of Object.entries(raw)) out[name.toLowerCase()] = typeof value === "string" ? value : JSON.stringify(value);
  return out;
}

const resendInbound: InboundMail = {
  async get(emailId) {
    const id = encodeURIComponent(emailId);
    const email = (await read(`/${id}`)) as { text?: unknown; html?: unknown; headers?: unknown; attachments?: unknown };
    let attachments: ReceivedAttachment[] = [];
    if (Array.isArray(email.attachments) && email.attachments.length > 0) {
      const list = (await read(`/${id}/attachments`)) as { data?: unknown };
      attachments = (Array.isArray(list.data) ? list.data : []).map((a: Record<string, unknown>) => ({
        fileName: str(a.filename) || "attachment",
        contentType: str(a.content_type) || "application/octet-stream",
        inline: a.content_disposition === "inline",
        sizeBytes: typeof a.size === "number" ? a.size : 0,
        downloadUrl: str(a.download_url),
      }));
    }
    return { text: str(email.text), html: str(email.html), headers: headersOf(email.headers), attachments };
  },

  async download(attachment, maxBytes) {
    if (attachment.sizeBytes > maxBytes) return null;
    if (!attachment.downloadUrl.startsWith("https://")) throw new Error("The received file has no download address.");
    const answer = await fetch(attachment.downloadUrl);
    if (!answer.ok || !answer.body) throw new Error(`The received file could not be read (${answer.status}).`);
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = answer.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.byteLength;
    }
    return bytes;
  },
};

let override: InboundMail | null = null;

/** Tests: read received mail from here; null restores the email service. */
export function setInboundMailForTests(mail: InboundMail | null) {
  override = mail;
}

export function getInboundMail(): InboundMail {
  return override ?? resendInbound;
}
