import { cache } from "react";
import { getCommunicationsOpenTo } from "@/src/access/communications";

/** Who Communications is open to, read once a request for the menu, Home and the module's pages. */
export const communicationsOpenTo = cache(getCommunicationsOpenTo);
