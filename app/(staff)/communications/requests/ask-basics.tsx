import { AUDIENCE_MAX, WHAT_MAX, type RequestInput } from "@/data/communications/model";
import type { basicsFor } from "@/data/communications/basics";
import { LINE_MAX, type RequestWhen } from "@/data/communications/request";
import { field, name, off, on, over, pill, Problem, quiet, Required, tall, type Change } from "./ask-fields";

type Props = {
  value: RequestInput;
  set: <K extends keyof RequestInput>(key: K, v: RequestInput[K]) => void;
  answer: Change;
  fields: Record<string, string>;
  asks: ReturnType<typeof basicsFor>;
  /** Nothing before today, unless a request being changed already has an earlier day. */
  today?: string;
  /** "Who asked?", for whoever handles requests. */
  askedBy?: React.ReactNode;
};

const WHEN: [RequestWhen, string][] = [
  ["date", "On a date"],
  ["unsure", "Not sure yet"],
  ["none", "Not an event"],
];

/** Story 22.16: what is asked of every kind that needs it. */
export function AskBasics({ value, set, answer, fields, asks, today, askedBy }: Props) {
  return (
    <section aria-label="The basics" className="grid gap-4 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card min-[760px]:grid-cols-2 min-[760px]:p-5">
      <label className={field}>
        <span className={name}>
          What is it for? <Required />
        </span>
        <input className={tall} value={value.what} maxLength={WHAT_MAX} onChange={(e) => set("what", e.target.value)} aria-invalid={fields.what ? true : undefined} aria-required />
        <span className={quiet}>Like: Soup Supper</span>
        <Problem text={fields.what} />
      </label>
      {askedBy}
      {asks.audience ? (
        <label className={field}>
          <span className={name}>
            Who is it for? <Required />
          </span>
          <input className={tall} value={value.audience} maxLength={AUDIENCE_MAX} onChange={(e) => set("audience", e.target.value)} aria-invalid={fields.audience ? true : undefined} aria-required />
          <span className={quiet}>Like: Families with young kids</span>
          <Problem text={fields.audience} />
        </label>
      ) : null}
      {asks.when ? (
        <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0 min-[760px]:col-span-2">
          <legend className={`mb-1.5 ${name}`}>When is it?</legend>
          <div className="flex flex-wrap gap-2">
            {WHEN.map(([key, label]) => (
              <label key={key} className={`${pill} ${value.when === key ? on : off}`}>
                <input type="radio" name="when" className={over} checked={value.when === key} onChange={() => set("when", key)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {asks.date ? (
        <div className="grid gap-4 min-[760px]:col-span-2 min-[760px]:grid-cols-3">
          <label className={field}>
            <span className={name}>Date {asks.dateNeeded ? <Required /> : null}</span>
            <input type="date" className={tall} value={value.date} min={today} onChange={(e) => set("date", e.target.value)} aria-invalid={fields.date ? true : undefined} aria-required={asks.dateNeeded || undefined} />
            <Problem text={fields.date} />
          </label>
          {(
            [
              ["time", "What time?", "5:00 PM"],
              ["place", "Where is it?", "Fellowship hall"],
            ] as const
          ).map(([key, label, example]) => (
            <label key={key} className={field}>
              <span className={name}>{label}</span>
              <input className={tall} value={value.answers[key]} maxLength={LINE_MAX} onChange={(e) => answer(key, () => ({ [key]: e.target.value }))} />
              <span className={quiet}>Like: {example}</span>
              <Problem text={fields[key]} />
            </label>
          ))}
        </div>
      ) : null}
    </section>
  );
}
