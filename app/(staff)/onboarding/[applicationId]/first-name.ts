// The first word of a person's name, for the short way the new hire's screen speaks of people.

export const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? name;
