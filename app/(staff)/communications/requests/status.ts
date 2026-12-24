import type { ChipVariant } from "@/app/ui/chip";
import type { RequestStatus } from "@/src/communications/model";

export const STATUS_CHIP: Record<RequestStatus, ChipVariant> = { sent: "info", asked: "warning", planned: "success", removed: "warning", declined: "neutral" };
