// What the stage board is given to draw: its columns and its cards.

import type { ApplicationOutcome, ApplicationRating } from "@/data/hiring/model";
import type { RowPerson } from "./row-actions";

export type BoardColumn = { id: string; name: string };

export type BoardCard = {
  id: string;
  name: string;
  href: string;
  stageId: string;
  rating: ApplicationRating | null;
  outcome: ApplicationOutcome | null;
  /** Story 17.3: its ⋯ menu. */
  person: RowPerson;
  /** Ended and archived candidates don't move. */
  movable: boolean;
  notOpened: boolean;
  needs: string[];
  /** The list's last-contact cell, rendered by the server. */
  contact: React.ReactNode;
};
