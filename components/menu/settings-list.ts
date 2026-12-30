import type { SettingValueKey } from "@/data/access/settings-values";
import { can, type Permission, type Who } from "@/data/identity/permissions";

/**
 * Story 19.7: every setting, the one table. It draws the Settings page and its search, each module's list of settings
 * and the menu entries, and says which section a settings page belongs to. A row's `permission` is the one its page
 * checks, so nothing is listed that its page would refuse; the pages and actions still check it themselves.
 */
export type SettingsGroupKey = "portal" | "hiring" | "onboarding" | "receipts" | "communications";

export type SettingsGroup = { key: SettingsGroupKey; title: string };

export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  { key: "portal", title: "People and portal" },
  { key: "hiring", title: "Hiring" },
  { key: "onboarding", title: "Onboarding" },
  { key: "receipts", title: "Receipts" },
  { key: "communications", title: "Communications" },
];

export type Setting = {
  group: SettingsGroupKey;
  href: string;
  name: string;
  /** One plain line, where the name is not enough. */
  line?: string;
  /** Other words people look for it by. */
  words?: string;
  permission: Permission;
  /** What the row shows on the right, where there is something to show. */
  value?: SettingValueKey;
};

export const SETTINGS: readonly Setting[] = [
  { group: "portal", href: "/settings/users", name: "People", line: "Who can sign in, and what each person can use", words: "users staff invite add email accounts login roles access modules admin who can use it open to finance deactivate", permission: "user.manage", value: "people" },
  { group: "portal", href: "/settings/home", name: "Home page", line: "Links, guides and the notice everyone sees", words: "portal quick links resources announcement pinned notice news", permission: "portal.manage" },
  { group: "portal", href: "/settings/time-off", name: "Time off", line: "Who says yes or no", words: "vacation days off leave pto holiday approve approver request absence sick", permission: "time_off.set_up", value: "timeOff" },
  { group: "portal", href: "/settings/access-log", name: "Access log", line: "Who signed in, looked at or changed what", words: "audit history activity security events", permission: "access_log.read" },

  { group: "hiring", href: "/settings/templates", name: "Message templates", line: "Emails to candidates, yours and the automatic ones", words: "email wording letters welcome reminder acknowledgment decline", permission: "message.send", value: "messageTemplates" },
  { group: "hiring", href: "/settings/interviews", name: "Interview templates", line: "The kind, length and who interviews", words: "interviews setup interviewers schedule", permission: "role.manage", value: "interviewTemplates" },
  { group: "hiring", href: "/settings/calendar", name: "Calendar", line: "Google Calendar and interview times", words: "google availability hours scheduling connect", permission: "role.manage", value: "calendar" },
  { group: "hiring", href: "/settings/website", name: "Job listings page", line: "Links and the job list to put on the church website", words: "website embed careers jobs snippet button", permission: "role.manage" },
  { group: "hiring", href: "/settings/records", name: "Records and holds", line: "How long applicant records are kept, and legal holds", words: "retention purge delete legal hold export candidates", permission: "record.manage" },

  { group: "onboarding", href: "/settings/onboarding", name: "Steps", line: "What happens when someone starts or leaves", words: "checklist checklists onboarding offboarding leaving templates new staff tasks files who does what office tech payroll", permission: "onboarding.manage", value: "checklists" },
  { group: "onboarding", href: "/settings/onboarding/good-to-know", name: "Good to know", line: "What every new hire can read", words: "questions answers faq welcome", permission: "onboarding.manage" },

  { group: "receipts", href: "/settings/receipts/accounts", name: "Accounts", line: "The budget list receipts go under", words: "budget chart of accounts numbers import csv year", permission: "receipts.set_up", value: "accounts" },
  { group: "receipts", href: "/settings/receipts/mileage", name: "Mileage rate", words: "miles irs per mile driving trips reimbursement", permission: "receipts.set_up", value: "mileageRate" },
  { group: "receipts", href: "/settings/receipts/church", name: "Church address", line: "A one-tap place when logging a trip", words: "location map trips start", permission: "receipts.set_up", value: "churchAddress" },
  { group: "receipts", href: "/settings/receipts/reports", name: "Send reports to", line: "Where receipts and mileage reports are emailed", words: "email office address finance hand in", permission: "receipts.set_up", value: "reportEmails" },
  { group: "receipts", href: "/settings/receipts/move", name: "Move from the old app", line: "Bring in receipts and trips from the old receipt app", words: "import migrate backup transfer", permission: "receipts.move" },

  { group: "communications", href: "/settings/communications/places", name: "Places", line: "Where things go out, and how many weeks each level gets", words: "channels bulletin social email announcements levels lead time", permission: "communications.manage", value: "places" },
  { group: "communications", href: "/settings/communications/deadlines", name: "Deadlines", line: "How early staff need to ask", words: "weeks notice lead time early late request answer design video sign-up busy seasons", permission: "communications.manage" },
  { group: "communications", href: "/settings/communications/design-site", name: "Design site", line: "Where the design team takes requests", words: "design request form website address link graphics", permission: "communications.manage", value: "designSite" },
  { group: "communications", href: "/settings/communications/planning-center", name: "Planning Center", line: "Brings its events into the calendar", words: "events calendar connect connection key church center", permission: "communications.connect", value: "planningCenter" },
];

export const settingsFor = (who: Who): Setting[] => SETTINGS.filter((s) => can(who, s.permission));

/** The group of the settings page at `pathname`; none for `/settings` itself. */
export function settingsGroupOf(pathname: string): SettingsGroupKey | undefined {
  const area = pathname.split("/")[2];
  return area ? SETTINGS.find((s) => s.href.split("/")[2] === area)?.group : undefined;
}

/** The setting of a list that `pathname` is inside: the longest address that fits. */
export function currentSetting<S extends { href: string }>(settings: readonly S[], pathname: string): S | undefined {
  return settings.filter((s) => pathname === s.href || pathname.startsWith(`${s.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
}

/** Every word typed is somewhere in the row's name, line or other words. */
export function matchesSetting(setting: Pick<Setting, "name" | "line" | "words">, query: string): boolean {
  const hay = `${setting.name} ${setting.line ?? ""} ${setting.words ?? ""}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
