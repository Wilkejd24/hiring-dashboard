import type { Account, ChartYear, ImportMode } from "@/data/receipts/accounts";
import type { Rate } from "@/data/receipts/mileage";
import type { FoundPlace } from "@/data/receipts/places";
import type { ReceiptSettings } from "@/data/receipts/settings";
import type { SavedPlace } from "@/data/receipts/trips";

/**
 * Setting up receipts and mileage (story 21.1): the chart of accounts and mileage rates.
 * Everything needs `receipts.set_up`. Changes are recorded with ids, years, counts and enum
 * values only: never an amount, a rate or a name.
 */

export type { Account, ChartYear, FoundPlace, ImportMode, Rate, ReceiptSettings, SavedPlace };
export { assertReceiptsSetup } from "./receipts-setup-change";
export { ACCOUNT_GONE, addAccount, getReceiptAccounts, renameAccount, setAccountRetired, type ReceiptAccounts } from "./receipts-setup-accounts";
export { addChartYear, applyImport, CONFIRM_RETIRE, previewImport, PREVIEW_STALE, type ImportDone, type ImportPreview } from "./receipts-setup-chart";
export { confirmMileageRate, getMileageSetup, isRateCheckDue, RATE_GONE, saveMileageRate, setRateCheckMonths, type MileageSetup } from "./receipts-setup-rates";
export { getChurchSetup, searchChurchPlaces, setChurchPlace } from "./receipts-setup-church";
export { getChurchReportEmails, setChurchReportEmails } from "./receipts-setup-report-emails";
