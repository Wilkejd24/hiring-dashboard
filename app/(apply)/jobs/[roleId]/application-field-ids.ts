// Which element on the application form holds each fixed field, so a message can take the person to it.

/** The id of each fixed field, for the error summary's links. */
export const FIELD_IDS: Record<string, string> = {
  firstName: "apply-first-name",
  lastName: "apply-last-name",
  email: "apply-email",
  phone: "apply-phone",
  addressLine1: "apply-address1",
  addressLine2: "apply-address2",
  addressCity: "apply-city",
  addressState: "apply-state",
  addressPostalCode: "apply-zip",
  resume: "apply-resume",
  coverLetter: "apply-cover",
};
