import { cache } from "react";
import { financeInUse as read } from "@/data/access/receipts-finance";

/** Whether Finance is in use, read once a request for the menu, Home and the pages. */
export const financeInUse = cache(read);
