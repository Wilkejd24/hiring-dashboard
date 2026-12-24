/**
 * The old receipt app's wheel colours: the church's palette in a fixed order, dark and light by turns so that
 * neighbouring slices differ in lightness, not hue alone. "Other" is a neutral grey.
 */
const COLORS = ["#945733", "#93a9a6", "#5f483d", "#cdb587", "#607962", "#deb7a0", "#302f2e", "#cbcc96"];
const OTHER = "#c1c1c0";

export type SliceColor = number | "other";
export const swatch = (c: SliceColor) => (c === "other" ? OTHER : COLORS[c]!);
export const MAX_SLICES = COLORS.length;
