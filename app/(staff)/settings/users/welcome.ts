import type { Actor } from "@/src/access";
import { getCommunicationsOpenTo } from "@/src/access/communications";
import { getReceiptsNow } from "@/src/access/receipts-finance";
import { sendWelcome, type WelcomeResult } from "@/src/access/welcome";
import { modulesFor, type PortalModule } from "../../modules";

/** Story 19.24: a few words for each module, for the welcome email. */
const AREA_LINES: Record<PortalModule["key"], string> = {
  hiring: "see roles and candidates",
  onboarding: "see how new staff are getting started",
  receipts: "hand in receipts and mileage",
  communications: "see the communications plan",
};

/** Sends the welcome email, naming only the modules the menu would show this person today. */
export function sendWelcomeTo(actor: Actor | null, id: string): Promise<WelcomeResult> {
  return sendWelcome(actor, id, async (person) => {
    const [receipts, communications] = await Promise.all([getReceiptsNow(), getCommunicationsOpenTo()]);
    return modulesFor(person, receipts.openTo, communications).map((m) => `${m.title}: ${AREA_LINES[m.key]}`);
  });
}
