/** Step 2 of the import: match the file's stage names and outcomes to this role's. */
import { outcomeChoices, SKIP_STAGE, type DistinctValue, type OutcomeChoice } from "@/data/core/import-values";
import { inputClass } from "@/components/controls/styles";
import type { Role } from "./import-types";
import { plural } from "./plural";
import { th } from "./table-cells";

const OUTCOME_OPTION: Record<OutcomeChoice, string> = { declined: "Declined", withdrew: "Withdrew", hired: "Hired", none: "No outcome" };

export function StepMatch({
  role,
  stages,
  outcomes,
  stageChoices,
  outcomeChoices: chosenOutcomes,
  onStage,
  onOutcome,
}: {
  role: Role;
  stages: DistinctValue[];
  outcomes: DistinctValue[];
  stageChoices: Record<string, string>;
  outcomeChoices: Record<string, OutcomeChoice | "">;
  onStage: (key: string, value: string) => void;
  onOutcome: (key: string, value: OutcomeChoice | "") => void;
}) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {stages.length > 0 ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="match-stages">
          <h4 className="mb-1">Match stages</h4>
          <p className="mb-2 text-sm">
            The file uses {plural(stages.length, "stage name")}. Choose the stage in this role for each one.
          </p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={th}>In the file</th>
                <th scope="col" className={th}>Rows</th>
                <th scope="col" className={th}>Stage in this role</th>
              </tr>
            </thead>
            <tbody>
              {stages.map((s) => (
                <tr key={s.key} className="border-b border-border last:border-b-0" data-testid="stage-match-row">
                  <td className="px-3 py-2">{s.label || "(no stage)"}</td>
                  <td className="px-3 py-2 tabular-nums">{s.count}</td>
                  <td className="px-3 py-2">
                    <select
                      className={inputClass}
                      value={stageChoices[s.key] ?? ""}
                      aria-label={`Stage in this role for ${s.label ? `“${s.label}”` : "rows with no stage"}`}
                      onChange={(e) => onStage(s.key, e.target.value)}
                    >
                      <option value="">Choose…</option>
                      {role.stages.map((stage) => (
                        <option key={stage.id} value={stage.id}>
                          {stage.name}
                        </option>
                      ))}
                      <option value={SKIP_STAGE}>Don&apos;t import these rows</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {outcomes.length > 0 ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="match-outcomes">
          <h4 className="mb-1">Match outcomes</h4>
          <p className="mb-2 text-sm">Choose what each outcome in the file means here.</p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={th}>In the file</th>
                <th scope="col" className={th}>Rows</th>
                <th scope="col" className={th}>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {outcomes.map((o) => (
                <tr key={o.key} className="border-b border-border last:border-b-0" data-testid="outcome-match-row">
                  <td className="px-3 py-2">{o.label}</td>
                  <td className="px-3 py-2 tabular-nums">{o.count}</td>
                  <td className="px-3 py-2">
                    <select
                      className={inputClass}
                      value={chosenOutcomes[o.key] ?? ""}
                      aria-label={`Outcome for “${o.label}”`}
                      onChange={(e) => onOutcome(o.key, e.target.value as OutcomeChoice | "")}
                    >
                      <option value="">Choose…</option>
                      {outcomeChoices.map((c) => (
                        <option key={c} value={c}>
                          {OUTCOME_OPTION[c]}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
