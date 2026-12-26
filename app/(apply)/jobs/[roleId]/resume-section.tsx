// The application form's file card: the resume, and a cover letter or CV.

import { APPLICATION_FILE_ACCEPT, APPLICATION_FILE_HINT } from "@/data/core/document-types";
import { INTAKE_FIELDS } from "@/data/hiring/intake-form";
import { FieldError } from "@/components/assessments/field-error";
import { fileControl as fileInput, labelClass as label } from "@/components/assessments/field-styles";
import { section, sectionTitle } from "./application-section-styles";
import type { Fields } from "./check-application";
import { Required } from "./required-mark";

export function ResumeSection({
  fields,
  describedBy,
}: {
  fields: Fields;
  /** The ids a field is described by: its hint, and its message when it has one. */
  describedBy: (key: string, hint?: string) => string | undefined;
}) {
  return (
    <section className={section} data-testid="apply-files">
      <h2 id="files-title" className={sectionTitle}>
        Resume and cover letter or CV
      </h2>
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="apply-resume" className={label}>
            Resume
            <Required />
          </label>
          <input id="apply-resume" name={INTAKE_FIELDS.resume} type="file" accept={APPLICATION_FILE_ACCEPT} required className={fileInput} aria-invalid={fields.resume ? true : undefined} aria-describedby={describedBy("resume", "resume-hint")} />
          <p id="resume-hint" className="mt-1 text-sm text-text-muted">
            {APPLICATION_FILE_HINT}
          </p>
          <FieldError id="resume-error" message={fields.resume} />
        </div>
        <div>
          <label htmlFor="apply-cover" className={label}>
            Cover letter or CV <span className="font-normal text-text-muted">(optional)</span>
          </label>
          <input id="apply-cover" name={INTAKE_FIELDS.coverLetter} type="file" accept={APPLICATION_FILE_ACCEPT} className={fileInput} aria-invalid={fields.coverLetter ? true : undefined} aria-describedby={describedBy("coverLetter", "cover-hint")} />
          <p id="cover-hint" className="mt-1 text-sm text-text-muted">
            {APPLICATION_FILE_HINT}
          </p>
          <FieldError id="coverLetter-error" message={fields.coverLetter} />
        </div>
      </div>
    </section>
  );
}
