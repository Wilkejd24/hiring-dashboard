// What the fields of each kind of assessment are given by the form around them.

import type { AssessmentKey } from "@/data/hiring/assessments";
import type { Picks } from "./assessment-picks";

export type BodyProps = {
  assessment: AssessmentKey;
  p: Picks;
  update: (patch: Partial<Picks>) => void;
  /** The element id, posted name, message and message id of one of this assessment's fields. */
  id: (field: string) => string;
  name: (field: string) => string;
  err: (field: string) => string | undefined;
  errId: (field: string) => string;
};
