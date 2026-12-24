import { cache } from "react";
import { getReceiptsNow } from "@/src/access/receipts-finance";

/** Who the receipt module is open to and whether Finance is in use, read once a request for the menu, Home and the pages. */
const receiptsNow = cache(getReceiptsNow);
export const receiptsOpenTo = async () => (await receiptsNow()).openTo;
export const financeInUse = async () => (await receiptsNow()).financeInUse;
