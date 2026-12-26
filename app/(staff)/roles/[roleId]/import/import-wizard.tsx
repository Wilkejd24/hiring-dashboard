"use client";

import Link from "@/components/controls/link";
import { useState } from "react";
import type { ImportOutcome } from "@/data/access/import-confirm";
import type { ImportPreview } from "@/data/access/import";
import { distinctValues, namesOutcomes, namesStages, type DistinctValue } from "@/data/core/import-values";
import { roleStatusLabel } from "@/data/hiring/model";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { ImportProgress } from "./import-progress";
import type { Chip, Role, Step } from "./import-types";
import { plural } from "./plural";
import { post } from "./post-import";
import { StepChooseFile } from "./step-choose-file";
import { StepDone } from "./step-done";
import { StepMatch } from "./step-match";
import { StepReview } from "./step-review";
import { useChosenFiles } from "./use-chosen-files";

const FORBIDDEN = "Only the hiring manager can do that.";
/** F-R1: a confirm without a clear answer may have saved; a second Confirm would duplicate rows without email. */
const MAY_HAVE_SAVED = "The import may have saved. Check the role's candidate list before trying again.";

/**
 * The four-step import (E02-UX-79..88): 1 choose the CSV (and the Drive
 * folder ZIP), 2 match stages and outcomes, 3 review rows and files, 4 done.
 * Nothing is saved before the confirm on step 3; Back keeps every choice.
 */
export function ImportWizard({ role }: { role: Role }) {
  const [step, setStep] = useState<Step>(1);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [assignments, setAssignments] = useState<Record<string, number>>({});
  const [chip, setChip] = useState<Chip>("create");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportOutcome | null>(null);
  const { csv, zip, csvError, zipError, stageChoices, setStageChoices, outcomeChoicesState, setOutcomeChoices, chooseCsv, chooseZip } =
    useChosenFiles({ role, clearPreview: () => setPreview(null), clearAssignments: () => setAssignments({}) });

  useUnsavedGuard(csv !== null && step < 4 && !pending && error !== MAY_HAVE_SAVED, "Discard this import?");

  const file = csv?.parsed ?? null;
  const stagesInFile: DistinctValue[] = file && namesStages(file) ? distinctValues(file.rows, "stage") : [];
  const outcomesInFile: DistinctValue[] = file && namesOutcomes(file)
    ? distinctValues(file.rows, "outcome").filter((o) => o.key !== "")
    : [];
  const needsMatching = stagesInFile.length > 0 || outcomesInFile.length > 0;
  const matchingDone =
    stagesInFile.every((s) => Boolean(stageChoices[s.key])) && outcomesInFile.every((o) => Boolean(outcomeChoicesState[o.key]));

  function baseForm(stepName: "preview" | "confirm") {
    const form = new FormData();
    form.append("step", stepName);
    form.append("csv", new File([csv!.text], csv!.file.name, { type: "text/csv" }));
    const stages: Record<string, string> = {};
    for (const s of stagesInFile) stages[s.key] = stageChoices[s.key];
    const outcomes: Record<string, string> = {};
    for (const o of outcomesInFile) outcomes[o.key] = outcomeChoicesState[o.key];
    form.append("choices", JSON.stringify({ stages, outcomes }));
    return form;
  }

  async function runPreview() {
    if (!csv) return;
    setPending(true);
    setError(null);
    const form = baseForm("preview");
    form.append("entries", JSON.stringify(zip?.entries ?? []));
    const res = await post<ImportPreview>(role.id, "preview", form);
    setPending(false);
    if (!res.ok) {
      setError(res.error.code === "forbidden" ? FORBIDDEN : res.error.message);
      return;
    }
    // Back keeps choices: hand assignments survive for files still unmatched.
    const unmatched = new Set(res.data.files.unmatched.map((f) => f.name));
    const creating = new Set(res.data.rows.filter((r) => r.status !== "skipped").map((r) => r.index));
    setAssignments((a) => Object.fromEntries(Object.entries(a).filter(([name, row]) => unmatched.has(name) && creating.has(row))));
    setPreview(res.data);
    setChip(res.data.counts.create > 0 ? "create" : res.data.counts.linked > 0 ? "linked" : "skipped");
    setStep(3);
  }

  async function confirm() {
    if (!csv || !preview) return;
    setPending(true);
    setError(null);
    const form = baseForm("confirm");
    if (zip) form.append("zip", zip.file);
    form.append("assignments", JSON.stringify(assignments));
    const res = await post<ImportOutcome>(role.id, "confirm", form);
    setPending(false);
    if (!res.ok) {
      const code = res.error.code;
      // A lost answer may have saved; a server `save_failed` already says whether the save was tried.
      setError(code === "forbidden" ? FORBIDDEN : code === "network" ? MAY_HAVE_SAVED : res.error.message);
      return;
    }
    setResult(res.data);
    setStep(4);
  }

  function next() {
    setError(null);
    if (step === 1) {
      if (needsMatching) setStep(2);
      else void runPreview();
    } else if (step === 2) {
      void runPreview();
    }
  }

  function back() {
    setError(null);
    setStep(step === 3 && needsMatching ? 2 : 1);
  }

  return (
    <div className="flex flex-col gap-5" data-testid="import-wizard">
      <ImportProgress step={step} />

      {step === 1 ? (
        <StepChooseFile
          role={role}
          csvName={csv?.file.name ?? null}
          rowCount={csv?.parsed.rows.length ?? 0}
          zip={zip}
          csvError={csvError}
          zipError={zipError}
          onCsv={(f) => void chooseCsv(f)}
          onZip={(f) => void chooseZip(f)}
        />
      ) : null}

      {step === 2 ? (
        <StepMatch
          role={role}
          stages={stagesInFile}
          outcomes={outcomesInFile}
          stageChoices={stageChoices}
          outcomeChoices={outcomeChoicesState}
          onStage={(key, value) => setStageChoices((c) => ({ ...c, [key]: value }))}
          onOutcome={(key, value) => setOutcomeChoices((c) => ({ ...c, [key]: value }))}
        />
      ) : null}

      {step === 3 && preview ? (
        <StepReview
          preview={preview}
          chip={chip}
          onChip={setChip}
          assignments={assignments}
          onAssign={(name, row) =>
            setAssignments((a) => {
              const nextAssignments = { ...a };
              if (row === null) delete nextAssignments[name];
              else nextAssignments[name] = row;
              return nextAssignments;
            })
          }
        />
      ) : null}

      {step === 4 && result ? <StepDone result={result} /> : null}

      <div aria-live="polite" className="empty:hidden">
        {error ? (
          <div data-testid="import-error">
            {error === MAY_HAVE_SAVED ? (
              <ErrorBox>
                <span data-testid="import-may-have-saved">
                  {error}{" "}
                  <Link href={`/roles/${role.id}`} className={`${textButton} px-1`} data-testid="import-candidate-list">
                    Go to the candidate list
                  </Link>
                </span>
              </ErrorBox>
            ) : (
              <ErrorBox>{error}</ErrorBox>
            )}
          </div>
        ) : null}
      </div>

      {step < 4 ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Link data-cancel href={`/roles/${role.id}`} className={textButton} data-testid="cancel-import">
            Cancel import
          </Link>
          {step > 1 ? (
            <button type="button" className={secondaryButton} onClick={back} disabled={pending}>
              Back
            </button>
          ) : null}
          {step === 3 && preview ? (
            <button
              type="button"
              className={primaryButton}
              onClick={() => void confirm()}
              disabled={pending || preview.counts.create + preview.counts.linked === 0}
              data-testid="confirm-import"
            >
              {pending ? "Importing…" : `Import ${plural(preview.counts.create + preview.counts.linked, "candidate")}`}
            </button>
          ) : (
            <button
              type="button"
              className={primaryButton}
              onClick={next}
              disabled={pending || !csv || (step === 1 && zipError !== null) || (step === 2 && !matchingDone)}
              data-testid="import-next"
            >
              {pending ? "Next…" : "Next"}
            </button>
          )}
        </div>
      ) : null}
      {role.status === "filled" || role.status === "closed" ? (
        <p className="text-sm text-text-muted">
          This role is {roleStatusLabel(role.status)}: rows with no outcome are skipped.
        </p>
      ) : null}
    </div>
  );
}
