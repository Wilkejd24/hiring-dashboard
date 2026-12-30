/**
 * Story 26.2: the offboarding list as it starts, from the paper list the hiring manager gave. It is the seed of
 * migration `0094_offboarding_steps`; a test compares the two, and the test reset puts it back.
 */

import type { PossessionKind } from "./possession-kinds";
import { stepParts, type StepMark, type StepPart, type StepWho } from "./step-kinds";

export type StarterStep = { id: string; part: StepPart; position: number; title: string; details: string | null; who: StepWho; takesBack: PossessionKind | null; mark: StepMark | null };

type Row = [title: string, who: StepWho, more?: { details?: string; takesBack?: PossessionKind; mark?: StepMark }];

const LIST: Record<StepPart, Row[]> = {
  know: [
    ["Tell payroll", "office", { details: "Final pay, the salary worksheet, and when insurance ends." }],
    ["Move their files to the shared drive", "leaver"],
    ["Decide who takes over their work, and who gets their email", "supervisor", { mark: "takeover" }],
    ["Decide who tells the staff and the congregation, and when", "supervisor"],
  ],
  collect: [
    ["Keys and fob", "office", { takesBack: "keys" }],
    ["Computer or iPad", "tech", { takesBack: "computer" }],
    ["Charge card", "office", { takesBack: "charge_card" }],
    ["Last receipts and mileage", "leaver", { mark: "receipts" }],
  ],
  turn_off: [
    ["Email", "tech", { takesBack: "email", mark: "email", details: "1. Change the password.\n2. Sign them out everywhere.\n3. Send new mail to someone else.\nDon’t suspend the account yet: that stops new mail from arriving." }],
    ["Staff portal", "portal_admin", { mark: "portal_access" }],
    ["OneDrive and the Shared staff Drive", "tech", { takesBack: "drives" }],
    ["Planning Center", "office", { takesBack: "planning_center" }],
    ["Charge account online", "office", { takesBack: "charge_card" }],
    ["Amazon", "office", { takesBack: "amazon" }],
    ["Passwords of every shared account they used", "office", { takesBack: "shared_accounts", details: "Change each one, and update the account spreadsheet." }],
    ["Church calendar", "tech", { takesBack: "email" }],
    ["Copy machine scans", "tech", { takesBack: "copy_scans" }],
  ],
  week_after: [
    ["Photo off the app and the website", "office", { takesBack: "photo" }],
    ["Name off the door", "office", { takesBack: "door_name" }],
    ["Finish what the portal still lists for them", "supervisor", { mark: "leftovers" }],
    ["Final pay", "payroll", { details: "By the next regular payday." }],
  ],
  later: [["Stop passing on their email, and close the account", "tech", { takesBack: "email" }]],
};

export const STARTER_STEPS: readonly StarterStep[] = stepParts
  .flatMap((part) => LIST[part].map(([title, who, more], i) => ({ part, position: i + 1, title, who, details: more?.details ?? null, takesBack: more?.takesBack ?? null, mark: more?.mark ?? null })))
  .map((step, n) => ({ id: `0193c000-0000-7000-8000-000000000a${(n + 1).toString(16).padStart(2, "0")}`, ...step }));
