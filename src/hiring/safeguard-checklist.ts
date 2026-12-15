/**
 * The works-with-minors checklist (E06-REQ-24..27, story 6.5). The hiring
 * manager narrowed it to the background check on 2026-12-15; it is defined
 * here and only here, so adding an item later is one entry in this constant.
 * Each item stores only its state, when it was set and who set it (E06-REQ-27): never report contents or files. Item and state keys
 * are lowercase words joined by `_` (the database checks that shape, so a new
 * item needs no migration). The first state of each item is its starting
 * state; `complete` is the state that counts as done for the Hired gate.
 * Kept free of database imports so client components can use it.
 */
export const SAFEGUARD_CHECKLIST = [
  {
    item: "background_check",
    label: "Background check",
    states: [
      { state: "not_started", label: "Not started" },
      { state: "submitted", label: "Submitted" },
      { state: "cleared", label: "Cleared" },
      { state: "not_cleared", label: "Not cleared" },
    ],
    complete: "cleared",
  },
] as const satisfies readonly {
  item: string;
  label: string;
  states: readonly { state: string; label: string }[];
  complete: string;
}[];

export type SafeguardItem = (typeof SAFEGUARD_CHECKLIST)[number]["item"];

export const safeguardItems = SAFEGUARD_CHECKLIST.map((c) => c.item) as [SafeguardItem, ...SafeguardItem[]];

/** Every state key used by any item (for audit-detail checks). */
export const safeguardStates: readonly string[] = [...new Set(SAFEGUARD_CHECKLIST.flatMap((c) => c.states.map((s) => s.state)))];

export function checklistEntry(item: string) {
  return SAFEGUARD_CHECKLIST.find((c) => c.item === item) ?? null;
}

export function safeguardItemLabel(item: string): string | null {
  return checklistEntry(item)?.label ?? null;
}

export function safeguardStateLabel(item: string, state: string): string | null {
  return checklistEntry(item)?.states.find((s) => s.state === state)?.label ?? null;
}

/** True when `state` is one of `item`'s states. */
export function isSafeguardState(item: string, state: string): boolean {
  return safeguardStateLabel(item, state) !== null;
}

/** An item's state: the stored one, or its starting state when none is stored. */
export function stateOf(item: (typeof SAFEGUARD_CHECKLIST)[number], stored: ReadonlyMap<string, string>): string {
  return stored.get(item.item) ?? item.states[0].state;
}

/** E06-REQ-26: the labels of the items not yet complete, in checklist order. Empty means complete. */
export function openSafeguardItems(stored: ReadonlyMap<string, string>): string[] {
  return SAFEGUARD_CHECKLIST.filter((c) => stateOf(c, stored) !== c.complete).map((c) => c.label);
}

export function checklistIncompleteMessage(open: readonly string[]): string {
  return `Finish the works-with-minors checklist before marking anyone hired. Still open: ${open.join(", ")}.`;
}
