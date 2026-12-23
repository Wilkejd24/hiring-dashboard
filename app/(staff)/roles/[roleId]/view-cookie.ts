/** Story 17.1: List or Board, remembered on this device for each signed-in user. A cookie, so the server renders the right one. */
export type CandidateView = "list" | "board";
export const viewCookieName = (userId: string) => `candidate-view.${userId}`;
