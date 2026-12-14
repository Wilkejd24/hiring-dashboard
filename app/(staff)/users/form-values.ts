/**
 * The deactivate/reactivate form's hidden `active` field as `setUserActive`
 * expects it: "true" and "false" become booleans; anything else (missing,
 * "yes", a file) is passed on as is, so it is refused as invalid_input and
 * never read as "deactivate" (retro A10).
 */
export function activeFromForm(raw: FormDataEntryValue | null): unknown {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return raw;
}
