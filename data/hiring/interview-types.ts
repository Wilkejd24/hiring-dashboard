/** Interview types and lengths for browser components: no database imports (the settings are in `./scheduling-settings`). */

/** The fixed interview types: Phone, Video, In person. The stored `interview.type_name` is the label. */
export const INTERVIEW_TYPES = [
  { id: "phone", label: "Phone" },
  { id: "video", label: "Video" },
  { id: "in_person", label: "In person" },
] as const;

export type InterviewTypeId = (typeof INTERVIEW_TYPES)[number]["id"];

export function interviewTypeLabel(id: unknown): string | null {
  return INTERVIEW_TYPES.find((t) => t.id === id)?.label ?? null;
}

/** The only interview lengths, in minutes. */
export const INTERVIEW_LENGTHS = [30, 60, 90] as const;

export const INTERVIEW_LENGTH_DEFAULT = 60;
