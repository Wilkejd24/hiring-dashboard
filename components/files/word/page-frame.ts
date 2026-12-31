/**
 * The frame a drawn Word file sits in: an empty document whose content policy loads nothing from anywhere, and the
 * few styles of our own. The page is white in light and dark mode, as a PDF is.
 */

/** No scripts. Same origin only so this page can fill and size it; popups so a link opens in a new tab. */
export const FRAME_SANDBOX = "allow-same-origin allow-popups allow-popups-to-escape-sandbox";

const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

const STYLES = `
:root { color-scheme: light; }
html, body { margin: 0; padding: 0; overflow-x: hidden; }
.docx-wrapper { background: transparent !important; padding: 12px 0 0 !important; }
.docx-wrapper > section.docx { background: white; color: black; margin-bottom: 12px !important; }
/* The library pushes what follows the first section to the foot of the page. */
section.docx > article { flex: 0 0 auto !important; margin-bottom: 0 !important; }
img { max-width: 100%; }
a { overflow-wrap: anywhere; }
body.narrow .docx-wrapper { padding: 8px 0 0 !important; }
body.narrow section.docx { width: 100% !important; min-height: 0 !important; padding: 20px !important; overflow-wrap: anywhere; }
body.narrow section.docx > article { column-count: 1 !important; }
body.narrow table { max-width: 100%; width: 100% !important; }
body.narrow col { width: auto !important; }
body.narrow .docx-tab-stop { word-spacing: 0 !important; text-decoration: none !important; }
body.narrow svg { position: static !important; display: block; width: 100% !important; height: auto !important; margin: 0 !important; overflow: visible; }
body.narrow foreignObject { display: block; }
`;

export const FRAME_PAGE = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta charset="utf-8"><style>${STYLES}</style></head><body></body></html>`;
