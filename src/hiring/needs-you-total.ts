/** How many things "Needs you today" holds: what Home counts, and the menu's number beside Today (story 19.8). */
export const needsYouTotal = (data: { today: unknown[]; waiting: unknown[]; newByRole: unknown[] }) => data.today.length + data.waiting.length + data.newByRole.length;
