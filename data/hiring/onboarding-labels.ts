/** Onboarding task kinds and their labels for browser components: no library imports (the rest is in `./onboarding-template-model`). */

export const assigneeKinds = ["hiring_manager", "user", "new_hire"] as const;

export type AssigneeKind = (typeof assigneeKinds)[number];

/** E08-REQ-17: read and acknowledge a file, upload a file, give your details, or just tick it. */
export const hireTaskKinds = ["acknowledge", "upload", "details", "tick"] as const;

export type HireTaskKind = (typeof hireTaskKinds)[number];

export const ASSIGNEE_LABELS: Record<AssigneeKind, string> = {
  hiring_manager: "Hiring manager",
  user: "A staff member",
  new_hire: "New hire",
};

export const HIRE_TASK_KIND_LABELS: Record<HireTaskKind, string> = {
  acknowledge: "Read and acknowledge",
  upload: "Upload a file",
  details: "Give your details",
  tick: "Just do it",
};
