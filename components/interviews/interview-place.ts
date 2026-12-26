// Where an interview happens: the kinds of place, their labels and the starting choice.

import { CHURCH } from "@/data/core/church";
import type { InterviewTypeId } from "@/data/hiring/interview-types";

export type PlaceKind = "meet" | "in_person" | "phone" | "video";
export const WHERE_LABEL: Record<PlaceKind, string> = { meet: "Google Meet", in_person: "In person", phone: "Phone", video: "Video link" };

export const churchAddress = () => {
  const a = CHURCH.address;
  return `${a.street}, ${a.locality}, ${a.region} ${a.postalCode}`;
};

/** An interview type's place kind: Video becomes a Google Meet link while the calendar is connected, else a pasted video link. */
export function kindFor(type: InterviewTypeId, connected: boolean): PlaceKind {
  return type === "video" ? (connected ? "meet" : "video") : type;
}
