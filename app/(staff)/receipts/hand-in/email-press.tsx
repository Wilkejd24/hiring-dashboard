"use client";

import { useRef } from "react";
import Link from "@/app/ui/link";
import type { Emailed } from "@/src/access/receipts-report";
import type { ActionResult } from "@/src/core/result";
import { many } from "@/src/receipts/hand-in-model";
import { emailsWords } from "@/src/receipts/report-emails";
import { big } from "./parts";

/** "Email it" (story 21.11), the same on Hand in and in Make report. */

const HELD = "receipts.email-press";
type Held = { what: string; key: string };

function readHeld(): Held | null {
  try {
    return JSON.parse(sessionStorage.getItem(HELD) ?? "null") as Held | null;
  } catch {
    return null;
  }
}

/**
 * One key for one press. While it is not known whether the email went (no answer, or the service did not answer), the
 * same press again keeps its key, also after a reload, so it can never send twice. Anything else ticked is another press.
 */
export function usePressKey() {
  const held = useRef<Held | null>(null);
  const hold = (next: Held | null) => {
    held.current = next;
    try {
      if (next) sessionStorage.setItem(HELD, JSON.stringify(next));
      else sessionStorage.removeItem(HELD);
    } catch {
      // No storage here: the key is kept until the page is left.
    }
  };
  return {
    keyFor(what: string) {
      const last = held.current ?? readHeld();
      const next = last?.what === what ? last : { what, key: crypto.randomUUID() };
      hold(next);
      return next.key;
    },
    answered(result: ActionResult<Emailed>) {
      if (result.ok ? result.data.unmarked !== "save" : ["used", "refused"].includes(result.error.code)) hold(null);
    },
  };
}

export const NO_ANSWER = "No answer came back, so it may have gone. If these are still to hand in, press Email it again: it won’t send twice.";

/** "Emailed 3 receipts to office@example.org. You were copied. They're now handed in." */
export function emailedWords(r: Emailed, one: "receipt" | "trip"): string {
  const start = `Emailed ${many(r.count, one)} to ${emailsWords(r.sentTo)}. You were copied.`;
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
