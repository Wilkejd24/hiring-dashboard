/**
 * The HTML frame of every email: it looks like an ordinary typed email. No background, text colour, card or
 * header, so it follows the reader's light or dark mode. Pure; callers escape what they put inside.
 */

const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:15px;line-height:1.5;";

/** A paragraph of already-escaped HTML. */
export const plainParagraph = (html: string) => `<p style="margin:0 0 16px;">${html}</p>`;

/** The whole document around already-escaped blocks. The font is repeated on a `<div>`: some readers drop `<body>`. */
export function plainEmailHtml(blocks: string): string {
  return `<!doctype html>
<html><head><meta name="color-scheme" content="light dark"></head><body>
  <div style="${FONT}">
  ${blocks}
  </div>
</body></html>`;
}

/** An outlined button in the reader's own text colour. `href` and `label` come already escaped. */
export const plainButton = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;padding:8px 20px;border:1px solid;border-radius:4px;color:inherit;text-decoration:none;">${label}</a>`;
