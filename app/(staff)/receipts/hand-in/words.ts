import { churchDate } from "@/data/core/church-date";
import { shortPlace } from "@/data/receipts/trip-model";
import { dayWords } from "../words";

/** How the hand-in and finance screens name things. */

export const receiptTitle = (r: { vendor: string }) => r.vendor || "Untitled";

export const tripTitle = (t: { from: string; to: string; purpose: string }) => [t.from, t.to].filter(Boolean).map(shortPlace).join(" → ") || t.purpose || "Trip";

export const accountLine = (accounts: { number: string; name: string }[]) =>
  accounts.length === 0 ? "" : accounts.length === 1 ? `${accounts[0]!.number} ${accounts[0]!.name}` : `Split: ${accounts.map((a) => a.number).join(", ")}`;

/** "Dec 24", in church time. */
export const instantWords = (at: Date | string) => dayWords(churchDate(new Date(at)));
