
/**
 * Receipts and mileage (epic 21). All of the module's tables are made here, by migration 0077, so that the later
 * stories need no other. Amounts are whole cents, miles whole hundredths, rates whole ten-thousandths of a dollar.
 * Times are UTC; church days are `date`. These are financial records: no reference to a person cascades, and nothing
 * here refers to an applicant. `old_id` is the record's id in the old receipt app, for the move (story 21.6).
 */

export { receiptPerson, receiptSettings } from "./settings-schema";
export { receiptAccount, receiptChartYear, receiptMileageRate } from "./chart-schema";
export { receipt, receiptAccountChoice, receiptFile, receiptLineItem, receiptReading, receiptSplit } from "./receipt-schema";
export { receiptTrip, receiptUsualTrip } from "./trip-schema";
export { receiptHandIn, receiptHandInItem } from "./hand-in-schema";
