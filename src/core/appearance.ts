/** Story 19.11: how the staff pages look. `device` follows the phone's or computer's own setting. */
export const APPEARANCES = ["device", "light", "dark"] as const;
export type Appearance = (typeof APPEARANCES)[number];

export const APPEARANCE_COOKIE = "appearance";

/** Anything that is not a known choice, or no choice at all, follows the device. */
export function appearanceOf(value: unknown): Appearance {
  return APPEARANCES.find((a) => a === value) ?? "device";
}
