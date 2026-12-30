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
