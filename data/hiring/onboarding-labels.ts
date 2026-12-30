/** Onboarding task kinds and their labels for browser components: no library imports (the rest is in `./onboarding-template-model`). */

/** Story 26.2: the three jobs both lists use. Each is one staff member or nobody. */
export const jobs = ["office", "tech", "payroll"] as const;
export type Job = (typeof jobs)[number];
export const JOB_TITLES: Record<Job, string> = { office: "Office", tech: "Tech", payroll: "Payroll" };

export const assigneeKinds = ["hiring_manager", "user", "new_hire"] as const;

export type AssigneeKind = (typeof assigneeKinds)[number];

/** Story 26.2: a template step may also go to a job. On a started list it is the person who held it then. */
export const templateAssigneeKinds = ["hiring_manager", ...jobs, "user", "new_hire"] as const;

export type TemplateAssigneeKind = (typeof templateAssigneeKinds)[number];

/** E08-REQ-17: read and acknowledge a file, upload a file, give your details, or just tick it. */
export const hireTaskKinds = ["acknowledge", "upload", "details", "tick"] as const;

export type HireTaskKind = (typeof hireTaskKinds)[number];

export const ASSIGNEE_LABELS: Record<TemplateAssigneeKind, string> = {
  hiring_manager: "Hiring manager",
  ...JOB_TITLES,
  user: "A staff member",
  new_hire: "New hire",
};

export const HIRE_TASK_KIND_LABELS: Record<HireTaskKind, string> = {
  acknowledge: "Read and acknowledge",
  upload: "Upload a file",
  details: "Give your details",
  tick: "Just do it",
};
