
/**
 * What each thing in the old receipt app becomes in the portal (story 21.6). Pure functions: the check before moving
 * and the move itself use the same ones. A value that does not fit is never guessed: it is left empty and named.
 */

export { MOVE_ID_PREFIX, moveId } from "./map-values";
export { mapReceipt, receiptName, type MovedLine, type MovedReceipt, type MovedSplit } from "./map-receipt";
export { mapFile, type MovedFile, type Slots } from "./map-file";
export { mapTrip, mapUsualTrip, type MovedTrip } from "./map-trip";
export { handInDays } from "./hand-in-days";
export { mapSettings, planAccounts, planRates, type PortalPerson } from "./map-setup";
export { NO_DATE, oldTotals, yearTotals, type YearTotals } from "./year-totals";
