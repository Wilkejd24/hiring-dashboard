/** Attachments on a message a person sends (Epic 16, story 9). No database imports: the dialog uses these too. */

export const MAX_ATTACHMENTS = 5;

/**
 * All attached files together. The email service takes up to 40 MB after encoding (about a third bigger than the
 * files), and many mailboxes refuse more than 25 MB, so this leaves room for both.
 */
export const MAX_ATTACHMENTS_BYTES = 15 * 1024 * 1024;

export const TOO_MANY_ATTACHMENTS = `Attach ${MAX_ATTACHMENTS} files or fewer.`;
export const ATTACHMENTS_TOO_BIG = "The attached files are over 15 MB together. Remove one.";

export const attachmentSources = ["document", "company"] as const;
export type AttachmentSource = (typeof attachmentSources)[number];
export type AttachmentRef = { source: AttachmentSource; id: string };

/** "120 KB", "2.4 MB". */
export function fileSizeLabel(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
