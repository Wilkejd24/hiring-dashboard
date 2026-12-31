import { onPaper } from "./design-form-questions";
import { SIZE_OPTIONS } from "./print-questions";
import type { Answers } from "./request";

/** Story 22.16: the size of a design on paper, for the design team's list and in words. Pure. */

const EITHER_WAY = "Either way up is fine.";
const NOT_SAID = "not sure yet, pick it before sending";

/** The one of their sizes it is, when the answers name one. “You choose” is the upright one. */
export function paperSize({ text, lists }: Answers): "Letter portrait" | "Letter landscape" | "Tabloid portrait" | "Tabloid landscape" | "4x6 postcard" | "6x4 postcard" | undefined {
  if (!onPaper({ lists })) return;
  const wide = text.shape === "wide";
  if (text.size2 === "letter") return wide ? "Letter landscape" : "Letter portrait";
  if (text.size2 === "large") return wide ? "Tabloid landscape" : "Tabloid portrait";
  if (text.size2 === "postcard") return wide ? "6x4 postcard" : "4x6 postcard";
}

/** Size, which way up and sides, in words; "" when nothing was asked. Before 22.16 it is what the person typed. */
export function sizeWords({ form, text }: Answers): string {
  if (form !== 2) return text.dims ?? "";
  const named = SIZE_OPTIONS.find((o) => o.id === text.size2)?.label;
  const size = text.size2 === "other" ? (text.sizeOther ?? "") : text.size2 === "unsure" ? NOT_SAID : (named ?? "");
  const way = text.shape === "tall" ? "tall" : text.shape === "wide" ? "wide" : "";
  const said = [size, way].filter(Boolean).join(", ");
  const sides = text.sides === "both" ? "Both sides." : text.sides === "one" ? "One side." : "";
  return [said && `${said.replace(/\.$/, "")}.`, text.shape === "choose" ? EITHER_WAY : "", sides].filter(Boolean).join(" ");
}
