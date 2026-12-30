/**
 * Story 26.9: "Staff starting", the church's own onboarding list as a template, from the epic's "Starting" tables. It
 * is the seed of migration `0097_starting_list`; a test compares the two. The welcome, the handbook, the emergency
 * contact, the child-safety policy and the check-ins are the ones the portal already does, once each.
 */

import type { HireTaskKind, TemplateAssigneeKind } from "./onboarding-labels";
import type { Fit } from "./onboarding-fits";
import type { Gives } from "./onboarding-gives";
import { CHECK_IN_DETAILS } from "./onboarding-template-model";

export const STARTING_LIST_ID = "0193c000-0000-7000-8000-00000000b000";
export const STARTING_LIST_NAME = "Staff starting";

export type StartingStep = {
  id: string;
  position: number;
  title: string;
  details: string | null;
  assigneeKind: TemplateAssigneeKind;
  hireTaskKind: HireTaskKind | null;
  dueDay: number;
  onlyIfMinors: boolean;
  onlyFor: Fit[];
  gives: Gives | null;
};

const NOT_HERE = "The papers are not kept here.";

type Row = [dueDay: number, title: string, who: TemplateAssigneeKind, more?: { only?: Fit[]; details?: string; kind?: HireTaskKind; minors?: boolean; gives?: Gives }];

const LIST: Row[] = [
  // Before the offer is final.
  [-30, "Write the job description", "hiring_manager"],
  [-21, "Receive the signed offer letter", "hiring_manager"],
  [-15, "Background check done, before they start", "office"],
  // Two weeks before.
  [-14, "Send the welcome", "hiring_manager"],
  [-14, "Send the forms: W-4, IL-W-4, EFT authorization, and their part of the I-9", "payroll", { only: ["employee"], details: NOT_HERE }],
  [-14, "Send the W-9", "payroll", { only: ["contractor"], details: NOT_HERE }],
  [-14, "Insurance enrollment", "payroll", { only: ["full_time"], details: NOT_HERE }],
  [-14, "Update the salary worksheet and give it to payroll", "office", { only: ["employee"], details: "Pastors: no Social Security or Medicare withheld." }],
  [-14, "Housing allowance settled", "payroll", { only: ["pastor"] }],
  [-14, "Order a charge card", "office", { only: ["charge_card"] }],
  [-14, "Order or set up a computer or iPad", "tech", { only: ["computer"] }],
  [-14, "Send us a photo and a short bio", "new_hire", { kind: "upload" }],
  // The week before.
  [-7, "Workplace clean and ready", "office"],
  [-7, "Set up email in Google and add them to the church calendar", "tech", { gives: "email" }],
  [-7, "Invite them to the staff portal and choose their modules", "hiring_manager", { gives: "portal" }],
  [-7, "Access to Planning Center", "office", { gives: "planning_center" }],
  [-7, "Access to OneDrive and the Shared staff Drive", "tech", { gives: "drives" }],
  [-7, "Add their email to the copy machine for scans", "tech", { gives: "copy_scans" }],
  [-7, "Accounts the role needs, such as Amazon", "office", { gives: "amazon", only: ["amazon"] }],
  [-7, "Get keys and fob ready", "office", { only: ["keys"] }],
  [-7, "Name and title on the door", "office", { gives: "door_name", only: ["office"] }],
  [-7, "Ask staff to send a welcome note or email", "hiring_manager"],
  [-7, "Add them to the spreadsheet", "office"],
  [-3, "Staff handbook acknowledged", "new_hire", { kind: "acknowledge" }],
  [-3, "Emergency contact", "new_hire", { kind: "details" }],
  [-3, "Child-safety policy acknowledged", "new_hire", { kind: "acknowledge", minors: true }],
  // First day. One handover line for each thing, so that each says who gave it.
  [0, "Hand over keys and fob", "office", { gives: "keys", only: ["keys"] }],
  [0, "Hand over the computer or iPad", "tech", { gives: "computer", only: ["computer"] }],
  [0, "Hand over the charge card", "office", { gives: "charge_card", only: ["charge_card"] }],
  [0, "Check their I-9 documents", "payroll", { only: ["employee"], details: `Due within 3 business days. ${NOT_HERE}` }],
  [0, "Building tour, with the copy room", "hiring_manager"],
  [0, "Introduce them to the staff", "hiring_manager"],
  [0, "Go over the job description, responsibilities, hours, office hours, dress and meetings", "hiring_manager"],
  // First week.
  [5, "Show how receipts and reimbursements work, with the account sheet", "office"],
  [5, "Share key dates", "hiring_manager"],
  [5, "Share what is happening around the church and in other ministries", "hiring_manager"],
  [5, "Introduce them to the congregation, and to individual members", "hiring_manager"],
  [5, "Photo and bio in the app and on the website", "office", { gives: "photo" }],
  [5, "Set a date to create goals", "hiring_manager"],
  // First 90 days.
  [20, "Report the new hire to the state", "payroll", { details: "Within 20 days. The payroll provider may do it." }],
  [30, "30-day check-in", "hiring_manager"],
  [60, "60-day check-in", "hiring_manager", { details: CHECK_IN_DETAILS }],
  [90, "90-day check-in", "hiring_manager", { details: CHECK_IN_DETAILS }],
  [90, "Mandated reporter training", "new_hire", { kind: "tick", minors: true }],
];

export const STARTING_STEPS: readonly StartingStep[] = LIST.map(([dueDay, title, assigneeKind, more], i) => ({
  id: `0193c000-0000-7000-8000-00000000b0${(i + 1).toString(16).padStart(2, "0")}`,
  position: i + 1,
  title,
  details: more?.details ?? null,
  assigneeKind,
  hireTaskKind: more?.kind ?? null,
  dueDay,
  onlyIfMinors: more?.minors ?? false,
  onlyFor: more?.only ?? [],
  gives: more?.gives ?? null,
}));
