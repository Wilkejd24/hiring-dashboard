/** Story 26.3: the things we give and take back, for the server and the browser. */

export const possessionKinds = ["keys", "computer", "charge_card", "email", "planning_center", "drives", "amazon", "shared_accounts", "copy_scans", "door_name", "photo"] as const;
export type PossessionKind = (typeof possessionKinds)[number];

/** A line added by hand, beside the fixed kinds. */
export const OTHER = "other";

export const POSSESSION_LABELS: Record<PossessionKind, string> = {
  keys: "Keys and fob",
  computer: "Computer or iPad",
  charge_card: "Charge card",
  email: "Church email",
  planning_center: "Planning Center",
  drives: "Shared drives",
  amazon: "Amazon",
  shared_accounts: "Shared accounts",
  copy_scans: "Copy machine scans",
  door_name: "Name on a door",
  photo: "Photo on the website",
};

export const NOTE_MAX = 80;

/** The names as the closed card lists them: "Keys and fob, computer, Planning Center". */
export const POSSESSION_SHORT: Record<PossessionKind, string> = {
  keys: "keys and fob",
  computer: "computer",
  charge_card: "charge card",
  email: "church email",
  planning_center: "Planning Center",
  drives: "shared drives",
  amazon: "Amazon",
  shared_accounts: "shared accounts",
  copy_scans: "copy machine scans",
  door_name: "name on a door",
  photo: "website photo",
};

export function possessionSummary(lines: { kind: PossessionKind | typeof OTHER; label: string | null; has: boolean }[]): string {
  const rank = (kind: PossessionKind | typeof OTHER) => (kind === OTHER ? possessionKinds.length : possessionKinds.indexOf(kind));
  const names = lines
    .filter((l) => l.has)
    .sort((a, b) => rank(a.kind) - rank(b.kind))
    .map((l) => (l.kind === OTHER ? (l.label ?? "") : POSSESSION_SHORT[l.kind]));
  const list = names.join(", ");
  return list ? list[0]!.toUpperCase() + list.slice(1) : "Nothing on record yet";
}
