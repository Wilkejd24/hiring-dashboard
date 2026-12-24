/**
 * The old receipt app's wheel colours: the church's palette in a fixed order, dark and light by turns so that
 * neighbouring slices differ in lightness, not hue alone. "Other" is a neutral grey.
 * The colors are `--chart-1` to `--chart-8` and `--chart-other` in `globals.css`; dark mode has its own (story 19.11).
 */
const COUNT = 8;

export type SliceColor = number | "other";
export const swatch = (c: SliceColor) => (c === "other" ? "var(--chart-other)" : `var(--chart-${c + 1})`);
export const MAX_SLICES = COUNT;
