import { textarea } from "@/components/controls/styles";
import { LINE_MAX, LINES_MAX, type Answers, type Question } from "@/data/communications/request";
import { field, grows, name, off, on, over, pill, Problem, quiet, Required, tall, type Change } from "./ask-fields";

type Asked = Exclude<Question, { kind: "file" }>;

/** One question: how to think about it above the box, and an example inside or under it. */
export function Ask({ question: q, answers, today, problem, answer }: { question: Asked; answers: Answers; today?: string; problem?: string; answer: Change }) {
  // The form of story 22.16 marks what must be answered; the older one did not.
  const required = answers.form === 2 && q.needed !== undefined;
  const label = (
    <span className={name}>
      {q.label} {required ? <Required /> : null} {q.aside ? <span className={quiet}>{q.aside}</span> : null}
    </span>
  );
  const hint = q.hint ? <span className={quiet}>{q.hint}</span> : null;
  const write = (key: string, v: string) => answer(key, (was) => ({ text: { ...was.text, [key]: v } }));

  if (q.kind === "one" || q.kind === "many") {
    const options = q.options ?? [];
    const picked = q.kind === "many" ? (answers.lists[q.key] ?? []) : [answers.text[q.key] ?? q.fallback];
    const alone = options.filter((o) => o.alone).map((o) => o.id);
    const full = q.kind === "many" && q.most !== undefined && picked.length >= q.most;
    return (
      <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
        <legend className="mb-1.5">{label}</legend>
        {hint}
        <div className="flex flex-wrap gap-2">
          {options.map((o) => {
            const chosen = picked.includes(o.id);
            const blocked = full && !chosen && !o.alone;
            return (
              <label key={o.id} className={`${pill} ${chosen ? on : off} ${blocked ? "opacity-60" : ""}`}>
                <input
                  type={q.kind === "many" ? "checkbox" : "radio"}
                  name={q.key}
                  className={over}
                  checked={chosen}
                  disabled={blocked}
                  onChange={() => {
                    if (q.kind !== "many") return write(q.key, o.id);
                    const kept = (picked as string[]).filter((p) => (chosen ? p !== o.id : !alone.includes(p)));
                    answer(q.key, (was) => ({ lists: { ...was.lists, [q.key]: chosen ? kept : o.alone ? [o.id] : [...kept, o.id] } }));
                  }}
                />
                {o.label}
              </label>
            );
          })}
        </div>
        <Problem text={problem} />
      </fieldset>
    );
  }
  const value = answers.text[q.key] ?? "";
  const invalid = problem ? true : undefined;
  return (
    <label className={field}>
      {label}
      {hint}
      {q.kind === "lines" ? (
        <textarea className={`${textarea} ${grows} text-base`} rows={2} value={value} maxLength={LINES_MAX} onChange={(e) => write(q.key, e.target.value)} aria-invalid={invalid} aria-required={required || undefined} />
      ) : q.kind === "day" ? (
        <input type="date" className={tall} value={value} min={today} onChange={(e) => write(q.key, e.target.value)} aria-invalid={invalid} aria-required={required || undefined} />
      ) : (
        <input className={tall} value={value} maxLength={LINE_MAX} inputMode={q.count ? "numeric" : undefined} onChange={(e) => write(q.key, e.target.value)} aria-invalid={invalid} aria-required={required || undefined} />
      )}
      {q.example ? <span className={quiet}>Like: {q.example}</span> : null}
      <Problem text={problem} />
    </label>
  );
}
