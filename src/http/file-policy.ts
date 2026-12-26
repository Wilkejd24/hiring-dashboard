/**
 * What a private file's response says about framing and running. next.config.ts leaves the file routes out of the
 * app-wide framing rule, so each of their responses, "not found" included, sends this.
 */

const FRAMES = "frame-ancestors 'self'";

export const FRAMING = { "X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": FRAMES };

/** Nothing in a file may run. A browser's own PDF viewer does not work under a sandbox. */
export const filePolicy = (mediaType: string) => (mediaType === "application/pdf" ? FRAMING : { ...FRAMING, "Content-Security-Policy": `sandbox; default-src 'none'; ${FRAMES}` });
