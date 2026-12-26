import type { ChipVariant } from "@/components/display/chip";
import type { RequestStatus } from "@/data/communications/model";

export const STATUS_CHIP: Record<RequestStatus, ChipVariant> = { sent: "info", asked: "warning", planned: "success", removed: "warning", declined: "neutral" };
