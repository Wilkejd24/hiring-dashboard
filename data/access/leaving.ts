/**
 * What someone who has been deactivated leaves behind (story 19.9). Every read for it is here, so the offboarding
 * module can take it over later.
 * - Their receipts and trips not handed in are reached only while they are deactivated, checked in the same
 *   transaction, with the user row held so that a reactivation waits. An active person's are never opened.
 * - With finance access: the receipts themselves, and filling in what one is missing, from the person's page or from
 *   Finance. An admin without it: counts, and handing in what is ready.
 * - Nothing here runs as part of deactivating. Events hold ids, counts and field names, never amounts or names.
 */

export { getLeftReceipts, handInFor, listLeftPeople, type Left, type LeftFile, type LeftPerson, type LeftReceipt } from "./leaving-receipts";
export { fillLeftReceipt, findLeftFile, type FillInput } from "./leaving-fill";
export { getLeaving, leftInterviewsTx, leftLinksTx, type Leaving } from "./leaving-hiring";
export { getInHands, type InHands } from "./leaving-in-hands";
