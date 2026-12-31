// The permanent address of a role's candidate profile. The file behind it can change; this never does.

/** The path that forwards to the role's candidate profile file. */
export function profilePath(roleId: string): string {
  return `/jobs/${roleId}/profile`;
}
