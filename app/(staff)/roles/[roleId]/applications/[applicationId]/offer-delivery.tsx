"use client";

// How the candidate gets the scheduling link: our email, or a link the scheduler copies (remembered per staff user).

import { useMemo, useState } from "react";
import type { ScheduleData } from "@/data/access/interviews";
import { field } from "./schedule-field-label";

export function useOfferDelivery(data: ScheduleData | null) {
  const [chosenDelivery, setDeliveredBy] = useState<"email" | "staff" | null>(null);
  // Remembered per staff user in this browser; the dialog only renders once opened, so storage is read on the client.
  const deliveryKey = data ? `offer-delivery:${data.schedulerId}` : null;
  const remembered = useMemo<"email" | "staff">(() => {
    try {
      return deliveryKey && window.localStorage.getItem(deliveryKey) === "staff" ? "staff" : "email";
    } catch {
      return "email";
    }
  }, [deliveryKey]);
  const deliveredBy = chosenDelivery ?? remembered;
  function chooseDelivery(value: "email" | "staff") {
    setDeliveredBy(value);
    try {
      if (deliveryKey) window.localStorage.setItem(deliveryKey, value);
    } catch {
      // Not remembered; the choice still applies now.
    }
  }
  return { deliveredBy, chooseDelivery };
}

export function OfferDeliveryChoice({ deliveredBy, chooseDelivery }: ReturnType<typeof useOfferDelivery>) {
  return (
    <fieldset>
      <legend className={field}>How should they get the link?</legend>
      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-2 text-base">
          <input type="radio" name="offer-delivery" checked={deliveredBy === "email"} onChange={() => chooseDelivery("email")} data-testid="delivery-email" />
          Send our email
        </label>
        <label className="flex items-center gap-2 text-base">
          <input type="radio" name="offer-delivery" checked={deliveredBy === "staff"} onChange={() => chooseDelivery("staff")} data-testid="delivery-staff" />
          I&apos;ll send it myself (copy link)
        </label>
      </div>
    </fieldset>
  );
}
