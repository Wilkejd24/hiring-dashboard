"use client";

import { useRef } from "react";
import Link from "@/components/controls/link";
import type { Emailed } from "@/data/access/receipts-report";
import type { ActionResult } from "@/data/core/result";
import { many } from "@/data/receipts/hand-in-model";
import { emailsWords } from "@/data/receipts/report-emails";
import { big } from "./hand-in-parts";

/** "Email it" (story 21.11), the same on Hand in and in Make report. */

const HELD = "receipts.email-press";
/** The service remembers a key for a day. */
const HELD_MS = 20 * 60 * 60 * 1000;
type Held = Record<string, { key: string; at: number }>;

/**
 * One key for one press. While it is not known whether the email went (no answer, or the service did not answer), the
 * same press again keeps its key, so it can never send twice: also after a reload, in another tab, or after something
 * else was sent in between. Anything else ticked is another press.
 */
export function usePressKey() {
  const here = useRef<Held>({});
  const read = (): Held => {
    let kept: Held = {};
    try {
      kept = JSON.parse(localStorage.getItem(HELD) ?? "{}") as Held;
    } catch {
      // No storage here: the keys are kept until the page is left.
    }
    return Object.fromEntries(Object.entries({ ...here.current, ...kept }).filter(([, h]) => Date.now() - h.at < HELD_MS));
  };
  const keep = (next: Held) => {
    here.current = next;
    try {
      if (Object.keys(next).length) localStorage.setItem(HELD, JSON.stringify(next));
      else localStorage.removeItem(HELD);
    } catch {
      // As above.
    }
  };
  return {
    keyFor(what: string) {
      const held = read();
      const { key, at } = held[what] ?? { key: crypto.randomUUID(), at: Date.now() };
      keep({ ...held, [what]: { key, at } });
      return key;
    },
    answered(what: string, result: ActionResult<Emailed>) {
      if (result.ok ? result.data.unmarked === "save" : !["used", "refused"].includes(result.error.code)) return;
      const held = read();
      delete held[what];
      keep(held);
    },
  };
}

export const NO_ANSWER = "No answer came back, so it may have gone. If these are still to hand in, press Email it again: it won’t send twice.";

/** "Emailed 3 receipts to office@example.org. You were copied. They're now handed in." */
export function emailedWords(r: Emailed, one: "receipt" | "trip"): string {
  const start = r.sentTo ? `Emailed ${many(r.count, one)} to ${emailsWords(r.sentTo)}. You were copied.` : `${many(r.count, one)} ${r.count === 1 ? "was" : "were"} emailed.`;
  if (r.unmarked === "changed") return `${start} Something changed while it was sending, so nothing was marked handed in.`;
  if (r.unmarked === "save") return `${start} They couldn’t be marked handed in. Press Email it again to finish: it won’t send twice.`;
  if (!r.marked) return start;
  return `${start} ${r.marked === r.count ? (r.count === 1 ? "It’s now handed in." : "They’re now handed in.") : `${many(r.marked, one)} ${r.marked === 1 ? "is" : "are"} now handed in.`}`;
}

export const EMAIL_GONE = "The email has already gone.";

/** The button, or a link to say where reports go. */
export function EmailButton({ sendsTo, back, disabled, sending, onPress }: { sendsTo: string[]; back: "hand-in" | "mileage"; disabled: boolean; sending: boolean; onPress: () => void }) {
  if (!sendsTo.length)
    return (
      <Link href={`/receipts/send-to?back=${back}`} className={big("secondary")}>
        Set where to email it
      </Link>
    );
  return (
    <button type="button" className={big("secondary")} disabled={disabled} onClick={onPress}>
      {sending ? "Sending…" : "Email it"}
    </button>
  );
}

export function SendsTo({ sendsTo, back, practice = false }: { sendsTo: string[]; back: "hand-in" | "mileage"; practice?: boolean }) {
  if (!sendsTo.length) return null;
  return (
    <span className="break-words">
      Sends to {sendsTo.length > 2 ? `${sendsTo[0]} and ${sendsTo.length - 1} more` : emailsWords(sendsTo)}, with a copy to you.{" "}
      {practice ? null : (
        <Link href={`/receipts/send-to?back=${back}`} className="font-semibold text-accent">
          Change
        </Link>
      )}
    </span>
  );
}
