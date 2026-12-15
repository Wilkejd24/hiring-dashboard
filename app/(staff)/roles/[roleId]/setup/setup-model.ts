/** E07-REQ-119: the five steps, in order. `step=` in the address is the 1-based number. */
export const SETUP_STEPS = [
  { n: 1, name: "Details" },
  { n: 2, name: "Application" },
  { n: 3, name: "Stages" },
  { n: 4, name: "Candidate steps" },
  { n: 5, name: "Review and open" },
] as const;

/** A step number from `?step=`; anything else opens Details (E07-REQ-128). */
export function stepFromParam(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 1;
}

export function stepHref(roleId: string, step: number): string {
  return `/roles/${roleId}/setup?step=${step}`;
}
