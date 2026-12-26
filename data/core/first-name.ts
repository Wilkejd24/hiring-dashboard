// A person's first name, for wording that speaks of them by it.

export const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** The same, but a name that is only spaces comes back as it was, not as nothing. */
export const firstNameOrAll = (name: string) => name.trim().split(/\s+/)[0] || name;
