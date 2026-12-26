/** The shapes the import's steps pass around: the role, the step number and the review filter. */
import type { RoleStatus } from "@/data/hiring/model";

export type Role = { id: string; title: string; status: RoleStatus; stages: { id: string; name: string }[] };
export type Step = 1 | 2 | 3 | 4;
/** Which rows the review step is showing. */
export type Chip = "create" | "linked" | "skipped";
