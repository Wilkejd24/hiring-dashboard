import { Chip } from "@/app/ui/chip";
import type { MyTimeOff } from "@/src/access/time-off-views";

export function StateChip({ state }: { state: MyTimeOff["state"] }) {
  return state === "asked" ? <Chip variant="warning">Waiting</Chip> : state === "yes" ? <Chip variant="success">Yes</Chip> : <Chip variant="neutral">No</Chip>;
}
