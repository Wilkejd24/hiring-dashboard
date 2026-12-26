// What the steps of the Receipts move pass to each other.

import type { PersonCheck, PersonCompare, PersonMoved, PortalChoice, SharedCheck } from "@/data/access/receipts-move";
import type { OldPerson } from "@/data/receipts/move/wire";

export type Chosen = { old: OldPerson; portal: PortalChoice };
export type Checked = { shared: SharedCheck; people: (Chosen & { check: PersonCheck })[] };
export type Compared = (Chosen & { moved: PersonMoved; compare: PersonCompare })[];
export type Progress = { line: string; done: number; of: number };
