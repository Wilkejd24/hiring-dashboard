import type { CommunicationsLevel, HiringLevel, OnboardingLevel, ReceiptsLevel } from "@/data/identity/permissions";
import type { FullAccess } from "@/data/identity/permissions";

/** Story 19.22: each module's levels in the words people see. The last level is the one that runs the module. */
type Level<V extends string> = { value: V; label: string; line: string };
type ModuleLevels<K extends string, F extends keyof FullAccess, V extends string> = { key: K; title: string; field: F; levels: readonly [Level<V>, Level<V>, Level<V>] };

const HIRING: ModuleLevels<"hiring", "appRole", HiringLevel> = {
  key: "hiring",
  title: "Hiring",
  field: "appRole",
  levels: [
    { value: "staff", label: "Off", line: "No access to candidates or roles." },
    { value: "interviewer", label: "Interviewer", line: "Reads roles and candidates, and adds their own notes." },
    { value: "hiring_manager", label: "Hiring manager", line: "All hiring work: roles, candidates, messages and reports." },
  ],
};
const ONBOARDING: ModuleLevels<"onboarding", "onboardingLevel", OnboardingLevel> = {
  key: "onboarding",
  title: "Onboarding",
  field: "onboardingLevel",
  levels: [
    { value: "off", label: "Off", line: "Still sees and does any task given to them." },
    { value: "view", label: "View", line: "Sees new hires and how they are getting on." },
    { value: "manage", label: "Manage", line: "Sets up checklists and looks after new hires." },
  ],
};
const RECEIPTS: ModuleLevels<"receipts", "receiptsLevel", ReceiptsLevel> = {
  key: "receipts",
  title: "Receipts",
  field: "receiptsLevel",
  levels: [
    { value: "off", label: "Off", line: "No receipts or mileage." },
    { value: "own", label: "Own", line: "Adds and hands in their own receipts and mileage." },
    { value: "setup", label: "Own + setup", line: "Their own, plus the accounts and mileage rate." },
  ],
};
const COMMUNICATIONS: ModuleLevels<"communications", "communicationsLevel", CommunicationsLevel> = {
  key: "communications",
  title: "Communications",
  field: "communicationsLevel",
  levels: [
    { value: "off", label: "Off", line: "Still sees and does any design job given to them." },
    { value: "view", label: "View and ask", line: "Sees the plan and asks for things." },
    { value: "manage", label: "Manage", line: "Changes the plan, answers requests and sets it up." },
  ],
};

export const MODULE_LEVELS = [HIRING, ONBOARDING, RECEIPTS, COMMUNICATIONS] as const;
export type LeveledModule = (typeof MODULE_LEVELS)[number];

export const isPortalAdmin = (access: Pick<FullAccess, "appRole">) => access.appRole === "admin";

/** Where someone stands in a module: 0 is off. An admin is at the top of each. */
export function levelIndex(module: LeveledModule, access: FullAccess): number {
  if (isPortalAdmin(access)) return 2;
  // Not a level there is: off, as `can` reads it.
  return Math.max(0, module.levels.findIndex((l) => l.value === access[module.field]));
}

export const withLevel = (access: FullAccess, module: LeveledModule, value: string): FullAccess => ({ ...access, [module.field]: value });
