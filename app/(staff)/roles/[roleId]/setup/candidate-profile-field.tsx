/** The optional "Candidate profile" file link of the job listing, and the permanent link that forwards to it. */
import { PROFILE_FILE_MAX_LENGTH } from "@/data/hiring/role-input";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import type { Listing } from "./listing-values";

export function CandidateProfileField({ values, fields, permanentLink }: { values: Listing; fields: Record<string, string>; permanentLink: string }) {
  return (
    <div className="mt-4" data-testid="candidate-profile-field">
      <label htmlFor="role-profile-file" className="mb-1 block text-sm font-semibold">
        Candidate profile file (optional)
      </label>
      <input
        id="role-profile-file"
        name="profileFile"
        type="url"
        inputMode="url"
        autoComplete="off"
        maxLength={PROFILE_FILE_MAX_LENGTH}
        placeholder="https://"
        defaultValue={values.profileFile}
        aria-invalid={fields.profileFile ? true : undefined}
        aria-describedby={fields.profileFile ? "role-profileFile-error role-profile-file-hint" : "role-profile-file-hint"}
        className={inputClass}
      />
      <p id="role-profile-file-hint" className="mt-1 text-sm text-text-muted">
        Paste the link to the file, such as a PDF in Google Drive that anyone with the link can open. The job page then shows a link to it. Share this
        link. It works while the role is listed, and stays the same when you change the file: <span className="break-all font-semibold text-text" data-testid="profile-permanent-link">{permanentLink}</span>
      </p>
      <FieldError id="role-profileFile-error" message={fields.profileFile} />
    </div>
  );
}
