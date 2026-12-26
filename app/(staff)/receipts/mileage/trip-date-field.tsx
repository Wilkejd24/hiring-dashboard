/** The day of the trip: today, yesterday or another. */

import { input } from "@/components/controls/styles";
import { fieldError, pill } from "./trip-styles";

export const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

export function TripDateField({ today, date, setDate, picking, setPicking, error }: { today: string; date: string; setDate: (day: string) => void; picking: boolean; setPicking: (on: boolean) => void; error: string | undefined }) {
  const yesterday = dayBefore(today);
  return (
    <div className="flex flex-col gap-1.5">
      <p id="trip-date" className="text-sm font-semibold">
        Date
      </p>
      <div role="group" aria-labelledby="trip-date" className="flex flex-wrap gap-2">
        {(
          [
            ["Today", today],
            ["Yesterday", yesterday],
          ] as const
        ).map(([name, day]) => (
          <button
            key={name}
            type="button"
            aria-pressed={!picking && date === day}
            className={pill(!picking && date === day)}
            onClick={() => {
              setPicking(false);
              setDate(day);
            }}
          >
            {name}
          </button>
        ))}
        <button type="button" aria-pressed={picking} className={pill(picking)} onClick={() => setPicking(true)}>
          Pick a date
        </button>
      </div>
      {picking ? (
        <input aria-label="Date of the trip" type="date" className={`${input} min-h-12 text-base`} value={date} max={today > date ? today : date} onChange={(e) => setDate(e.target.value)} aria-invalid={error ? true : undefined} />
      ) : null}
      {error ? <span role="alert" className={fieldError}>{error}</span> : null}
    </div>
  );
}
