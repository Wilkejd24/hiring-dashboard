/** Initials avatar with a stable tint from the person's id (DESIGN.md "Avatar"). */

const TINT_COUNT = 5;

/** The tint pair for an id: the same id always gives the same pair. */
export function avatarTint(id: string): { bg: string; fg: string } {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  const n = (hash % TINT_COUNT) + 1;
  return { bg: `var(--avatar-${n}-bg)`, fg: `var(--avatar-${n}-text)` };
}

/** First letters of the first two words (letters and digits only; "(Pastor) Bob" gives "PB"). */
export function initials(name: string): string {
  const words = name.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+/u, "")).filter(Boolean);
  return words.slice(0, 2).map((w) => Array.from(w)[0]!.toLocaleUpperCase()).join("") || "?";
}

export function Avatar({ name, id, size = 32 }: { name: string; id: string; size?: 28 | 32 | 40 | 56 }) {
  const tint = avatarTint(id);
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold"
      style={{ width: size, height: size, background: tint.bg, color: tint.fg, fontSize: size >= 56 ? 18 : 13 }}
    >
      {initials(name)}
    </span>
  );
}
