import type { Actor } from "@/data/access";
import { sendWelcome, type WelcomeResult } from "@/data/access/welcome";
import { modulesFor, type PortalModule } from "@/components/menu/modules";

/** Story 19.24: a few words for each module, for the welcome email. */
const AREA_LINES: Record<PortalModule["key"], string> = {
  hiring: "see roles and candidates",
  onboarding: "see how new staff are getting started",
  receipts: "hand in receipts and mileage",
  communications: "see the communications plan",
};

/** Sends the welcome email, naming only the modules the menu would show this person today. */
export function sendWelcomeTo(actor: Actor | null, id: string): Promise<WelcomeResult> {
  return sendWelcome(actor, id, async (person) => modulesFor(person).map((m) => `${m.title}: ${AREA_LINES[m.key]}`));
}
