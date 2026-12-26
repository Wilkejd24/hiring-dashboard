/** The church's symbol, traced from its own site icon. Also used by the link card and `public/icon.svg`. */
export const CHURCH_MARK_PATH = "M449 797A400 400 0 0 0 800 400V0H400A400 400 0 0 0 350 797V449H82V350H350V82H449ZM532 350V449H717V350Z";

/** The symbol in Terracotta, straight on the surface (DESIGN.md "Logos"). The church's name is always beside it or in the link's label. */
export function ChurchMark({ size = 28 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 800 800" width={size} height={size} fill="currentColor" className="shrink-0 text-terracotta">
      <path fillRule="evenodd" d={CHURCH_MARK_PATH} />
    </svg>
  );
}
