/**
 * Which accounts to offer for a receipt (old app, src/lib/suggest). The order is the old app's: strong history with
 * this vendor alone; otherwise the model's pick from the reading, then weaker vendor history, then the accounts the
 * person uses most. Retired accounts are never offered. Pure: the check page runs it as the person types.
 */

export type SuggestAccount = { id: string; number: string; name: string; retired: boolean };
/** One past choice of this person's. A correction is when they changed what was suggested. Accounts go by number, so choices carry across years. */
export type Choice = { vendor: string; vendorName: string; number: string; at: number; correction: boolean };
export type Use = { number: string; at: number };
export type Suggestion = { accountId: string; reason: string };

const HALF_LIFE_DAYS = 90;
const CORRECTION_WEIGHT = 2;
const STRONG_MIN_WEIGHT = 3;
const STRONG_MIN_SHARE = 0.7;
const RECENT_WINDOW = 10;
const USAGE_HALF_LIFE_DAYS = 180;
const USAGE_MIN_ENTRIES = 3;
const USAGE_WINDOW = 60;
const DAY = 86_400_000;

const label = (a: SuggestAccount) => `${a.number} ${a.name}`;

function fromHistory(history: Choice[], vendor: string, byNumber: Map<string, SuggestAccount>, now: number) {
  const rows = history.filter((h) => vendor !== "" && h.vendor === vendor && byNumber.has(h.number)).sort((a, b) => b.at - a.at);
  if (rows.length === 0) return { ranked: [] as Suggestion[], strong: false };
  const weights = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    const w = Math.pow(0.5, Math.max(0, (now - r.at) / DAY) / HALF_LIFE_DAYS) * (r.correction ? CORRECTION_WEIGHT : 1);
    weights.set(r.number, (weights.get(r.number) ?? 0) + w);
    total += w;
  }
  const recent = rows.slice(0, RECENT_WINDOW);
  const vendorName = rows[0]!.vendorName || vendor;
  const top = [...weights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const ranked = top.map(([number]): Suggestion => {
    const account = byNumber.get(number)!;
    const n = recent.filter((r) => r.number === number).length;
    const reason = recent.length === 1 && n === 1 ? `You filed your last ${vendorName} receipt under ${label(account)}` : `You filed ${n} of your last ${recent.length} ${vendorName} receipts under ${label(account)}`;
    return { accountId: account.id, reason };
  });
  return { ranked, strong: total >= STRONG_MIN_WEIGHT && top[0]![1] / total >= STRONG_MIN_SHARE };
}

function fromHabits(usage: Use[], byNumber: Map<string, SuggestAccount>, now: number): Suggestion[] {
  if (usage.length < USAGE_MIN_ENTRIES) return [];
  const recent = [...usage].sort((a, b) => b.at - a.at).slice(0, USAGE_WINDOW);
  const weights = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const u of recent) {
    if (!byNumber.has(u.number)) continue;
    weights.set(u.number, (weights.get(u.number) ?? 0) + Math.pow(0.5, Math.max(0, now - u.at) / DAY / USAGE_HALF_LIFE_DAYS));
    counts.set(u.number, (counts.get(u.number) ?? 0) + 1);
  }
  return [...weights.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([number]) => {
      const account = byNumber.get(number)!;
      return { accountId: account.id, reason: `One of your most-used accounts (${counts.get(number)} of your last ${recent.length} receipts: ${label(account)})` };
    });
}

export function suggestAccounts(input: { vendor: string; accounts: SuggestAccount[]; history: Choice[]; usage: Use[]; modelNumbers: string[]; now: number }): Suggestion[] {
  const byNumber = new Map(input.accounts.filter((a) => !a.retired).map((a) => [a.number, a]));
  const history = fromHistory(input.history, input.vendor, byNumber, input.now);
  if (history.strong) return history.ranked;
  const fromModel = input.modelNumbers.flatMap((n): Suggestion[] => {
    const account = byNumber.get(n);
    return account ? [{ accountId: account.id, reason: "Suggested from what is on the receipt" }] : [];
  });
  const merged: Suggestion[] = [];
  for (const s of [...fromModel, ...history.ranked, ...fromHabits(input.usage, byNumber, input.now)]) {
    if (merged.length >= 3) break;
    if (!merged.some((m) => m.accountId === s.accountId)) merged.push(s);
  }
  return merged;
}
