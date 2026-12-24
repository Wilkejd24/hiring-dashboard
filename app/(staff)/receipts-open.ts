import { cache } from "react";
import { getReceiptsOpenTo } from "@/src/access/receipts-setup";

/** Who the receipt module is open to, read once a request for the menu, Home and the module's pages. */
export const receiptsOpenTo = cache(getReceiptsOpenTo);
