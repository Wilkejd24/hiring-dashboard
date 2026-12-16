/**
 * E13-REQ-10: the frame for pages the church website shows inside an iframe.
 * Bare on purpose: no church header, no footer, no skip link. The page below
 * supplies its own `main`. Porcelain is the page colour (body).
 */
export default function EmbedLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
