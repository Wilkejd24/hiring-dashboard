/**
 * The built-in photos a role's card on `/jobs` can use (the church's own, copied
 * into `public/careers`). No uploads: the role stores one of these keys, or
 * null for the default. Safe to import from the browser.
 */
export const CARD_PHOTOS = [
  { key: "conversation", label: "Two people talking in the lobby", width: 800, height: 533, alt: "Two women talking and smiling in the church lobby" },
  { key: "worship", label: "Raised hand during worship", width: 800, height: 533, alt: "A raised hand in the congregation during worship, in black and white" },
  { key: "sunday", label: "Teaching on Sunday", width: 800, height: 800, alt: "A man speaking from the stage on a Sunday, with drums behind him" },
  { key: "growth-track", label: "Volunteers making sandwiches", width: 800, height: 800, alt: "Volunteers in Rooted shirts making sandwiches at a long table" },
  { key: "kids", label: "Kids on a blanket", width: 800, height: 800, alt: "Three young boys sitting together on a blanket" },
  { key: "outreach", label: "6K crowd", width: 800, height: 800, alt: "A large crowd in orange 6K shirts raising their hands in a park" },
] as const;

export type CardPhoto = (typeof CARD_PHOTOS)[number];
export type CardPhotoKey = CardPhoto["key"];

export const CARD_PHOTO_KEYS = CARD_PHOTOS.map((p) => p.key) as [CardPhotoKey, ...CardPhotoKey[]];

/**
 * The role's chosen photo, or a default picked from the role's id, so a role
 * with no choice keeps the same photo on every visit.
 */
export function cardPhotoFor(role: { id: string; cardPhoto: string | null }): CardPhoto {
  const chosen = CARD_PHOTOS.find((p) => p.key === role.cardPhoto);
  if (chosen) return chosen;
  // FNV-1a over the whole id.
  let hash = 0x811c9dc5;
  for (const char of role.id) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return CARD_PHOTOS[(hash >>> 8) % CARD_PHOTOS.length];
}
