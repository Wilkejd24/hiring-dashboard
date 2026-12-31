import { piecesOf, type DesignKind } from "./design-pieces";
import type { Given } from "./question";

const KINDS: DesignKind[] = ["event", "series", "shirts", "booklet", "big"];
/** Picking this many things makes it a big job as well. */
const BIG_FROM = 5;

/**
 * Story 22.14: the kinds of job a design request holds. Both clocks, the weeks to ask ahead and the design team's working
 * days, take the longest of them. A change is a small job whatever is picked; old answers keep the size they chose. Pure.
 */
export function designKinds({ text, lists }: Pick<Given, "text" | "lists">): DesignKind[] {
  const pieces = piecesOf(lists.pieces);
  if (pieces.length === 0) return [KINDS.find((kind) => kind === text.size) ?? "event"];
  if (text.make === "change") return ["event"];
  const kinds = [...new Set(pieces.map((p) => p.kind))];
  return pieces.length >= BIG_FROM ? [...kinds, "big"] : kinds;
}
