/**
 * Epic 14, story 14.5: the offer's fixed numbers, free of the database so the dialog (a client component)
 * and the server share them. `data/hiring/interview-offers.ts` re-exports them.
 */
export const OFFER_SLOTS_MIN = 2;
export const OFFER_SLOTS_MAX = 6;
export const OFFER_WINDOW_CHOICES = [7, 14, 21] as const;
export const OFFER_WINDOW_DEFAULT = 14;
