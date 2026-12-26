"use client";

import { useState } from "react";
import { SEND_LATER_MAX_DAYS, SEND_LATER_TIMES, type SendLaterTime } from "@/data/comms/send-later";
import { churchDate, shiftChurchDate } from "@/data/comms/model";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";

// Choosing the day and time a message is sent later.

/** Day and time, in church time. The times offered are the ones the dashboard honours (send-later.ts). */
export function SendTimeFields({
  value,
  onChange,
  disabled,
  error,
}: {
  value: SendLaterTime;
  onChange: (next: SendLaterTime) => void;
  disabled?: boolean;
  error?: string;
}) {
  const [today] = useState(() => churchDate(new Date()));
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-3">
        <div className="min-w-40 flex-1">
          <label htmlFor="send-date" className="eyebrow block">
            Day
          </label>
          <input
            id="send-date"
            type="date"
            className={inputClass}
            value={value.date}
            min={today}
            max={shiftChurchDate(today, SEND_LATER_MAX_DAYS)}
            required
            disabled={disabled}
            onChange={(e) => onChange({ ...value, date: e.target.value })}
            aria-describedby={error ? "send-time-error" : "send-time-hint"}
          />
        </div>
        <div className="min-w-32 flex-1">
          <label htmlFor="send-time" className="eyebrow block">
            Time (Central)
          </label>
          <select id="send-time" className={inputClass} value={value.time} disabled={disabled} onChange={(e) => onChange({ ...value, time: e.target.value })}>
            {SEND_LATER_TIMES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p id="send-time-hint" className="mt-1 text-[13px] text-text-muted">
        Between 7:00 AM and 9:45 PM.
      </p>
      <FieldError id="send-time-error" message={error} />
    </div>
  );
}
