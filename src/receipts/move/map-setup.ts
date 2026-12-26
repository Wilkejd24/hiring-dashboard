/** Which accounts, mileage rates and personal settings the move adds to what the portal has. */

import { ACCOUNT_GROUP_MAX, ACCOUNT_NAME_MAX, ACCOUNT_NUMBER, ACCOUNT_NUMBER_MAX, CHART_YEAR_MAX, CHART_YEAR_MIN } from "../model";
import { type OldAccount, type OldRate, type OldSettings } from "./wire";
import { day, moveId } from "./map-values";

type PortalAccount = { id: string; year: number; number: string; name: string };

/** Only missing accounts are added; what the portal has is never changed, and a different name is named. */
export function planAccounts(old: OldAccount[], existing: PortalAccount[], moved: ReadonlyMap<string, string> = new Map()) {
  const have = new Map(existing.map((a) => [`${a.year} ${a.number}`, a]));
  const add: OldAccount[] = [];
  const targets = new Map<string, string>();
  const problems: string[] = [];
  for (const a of old) {
    const before = moved.get(a.id);
    if (before) {
      targets.set(a.id, before);
      continue;
    }
    const number = a.number.trim();
    const found = have.get(`${a.year} ${number}`);
    if (found) {
      targets.set(a.id, found.id);
      if (found.name.trim() !== a.name.trim()) problems.push(`Account ${number} (${a.year}) is "${found.name}" in the portal and "${a.name}" in the old app. The portal's name stays.`);
      continue;
    }
    const usable =
      ACCOUNT_NUMBER.test(number) && number.length <= ACCOUNT_NUMBER_MAX && a.name.trim() !== "" && a.name.length <= ACCOUNT_NAME_MAX && (a.group?.length ?? 0) <= ACCOUNT_GROUP_MAX && Number.isInteger(a.year) && a.year >= CHART_YEAR_MIN && a.year <= CHART_YEAR_MAX;
    if (!usable) {
      problems.push(`Account ${a.number} "${a.name}" (${a.year}) is not one the portal can hold, so it is not added. Receipts under it move with no account.`);
      continue;
    }
    const added = { ...a, number };
    add.push(added);
    targets.set(a.id, moveId("account", a.id));
    have.set(`${a.year} ${number}`, { id: targets.get(a.id)!, year: a.year, number, name: a.name });
  }
  return { add, targets, problems };
}

/** A rate is added only where no rate of the portal covers any of its days. */
export function planRates(old: OldRate[], existing: { startsOn: string; endsOn: string | null; rate: number }[], moved: ReadonlySet<string> = new Set()) {
  const taken = existing.map((r) => ({ from: r.startsOn, to: r.endsOn, rate: r.rate }));
  const add: OldRate[] = [];
  const problems: string[] = [];
  for (const r of old) {
    if (moved.has(r.id)) continue;
    const to = r.to || null;
    const span = `${r.from} to ${to ?? "no end"}`;
    if (!day(r.from) || (to !== null && (!day(to) || to < r.from)) || !Number.isInteger(r.rate) || r.rate <= 0 || r.rate >= 100_000) {
      problems.push(`The mileage rate for ${span} is not a real rate, so it is not added.`);
      continue;
    }
    if (taken.some((t) => t.from === r.from && t.to === to && t.rate === r.rate)) continue;
    if (taken.some((t) => r.from <= (t.to ?? "9999-12-31") && t.from <= (to ?? "9999-12-31"))) {
      problems.push(`The old app's mileage rate for ${span} differs from the portal's for some of those days. The portal's rates stay.`);
      continue;
    }
    add.push({ ...r, to });
    taken.push({ from: r.from, to, rate: r.rate });
  }
  return { add, problems };
}

export type PortalPerson = { homeLabel: string | null; areaLabel: string | null; roleTitle: string } | null;

/** The person's saved place and role title, each only where the portal has none. */
export function mapSettings(old: OldSettings | null, existing: PortalPerson) {
  if (!old) return {};
  const patch: { homeLabel?: string; homeLat?: number; homeLon?: number; areaLabel?: string; areaLat?: number; areaLon?: number; roleTitle?: string } = {};
  const { homeLabel: label, homeLat: lat, homeLon: lon } = old;
  if (label && lat !== null && lon !== null) {
    if (old.homePrecision === "address") {
      if (!existing?.homeLabel) Object.assign(patch, { homeLabel: label, homeLat: lat, homeLon: lon });
    } else if (!existing?.areaLabel) Object.assign(patch, { areaLabel: label, areaLat: lat, areaLon: lon });
  }
  if (old.roleTitle.trim() && !existing?.roleTitle) patch.roleTitle = old.roleTitle.trim();
  return patch;
}
