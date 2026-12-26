import type { ReportEmails } from "@/data/receipts/report-emails";

/**
 * Handing in as the old app did (story 21.11), while Finance is not in use: the mileage report, and emailing the
 * receipts or the report to the office. All of it is one's own (`receipts.use`): the owner is the signed-in person.
 *
 * An email is marked handed in only once the email service has taken it, and only what its PDF held. The press makes
 * the key: the service sends once for a key, and the hand-in takes the key as its id, so the same press again finds
 * what it did. Events hold ids, counts and the number of addresses, never an address or what was in the PDF.
 */

export type { ReportEmails };
export { getReportEmails, setMyReportEmails } from "./receipts-report-addresses";
export { CHANGED, getMileageHandIns, getMileageReport, handInMileage, type Marked, type MileageReportRequest, type MileageSelection } from "./receipts-report-mileage";
export { EMAIL_PDF_BYTES, EMAIL_WORDS, type Emailed } from "./receipts-report-send";
export { emailMileage, emailReceipts, type EmailReceiptsRequest } from "./receipts-report-messages";
