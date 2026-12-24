/** How many things "Needs you today" holds: what Home counts, and the menu's number beside Today (story 19.8). */
export const needsYouTotal = (data: { today: unknown[]; waiting: unknown[]; newByRole: unknown[] }) => data.today.length + data.waiting.length + data.newByRole.length;

/** How many of Today's rows Home draws before "See all in Hiring". */
export const HOME_ROWS = 5;

/** The waiting rows Home draws: today's interviews take their places first. */
export const homeWaiting = <T>(today: unknown[], waiting: T[]): T[] => waiting.slice(0, Math.max(0, HOME_ROWS - today.length));
