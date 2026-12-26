// The real and made-up ids the staff-access tables are asked about.

/** Real records, and ids that name nothing: the answer to Staff must not differ. */
export type Ids = { roleId: string; applicationId: string; personId: string; id: string; token: string; linkId: string };
export const missing: Ids = {
  roleId: "0193e0a0-0000-7000-8000-0000000000a1",
  applicationId: "0193e0a0-0000-7000-8000-0000000000a2",
  personId: "0193e0a0-0000-7000-8000-0000000000a3",
  id: "0193e0a0-0000-7000-8000-0000000000a4",
  token: "not-a-token",
  linkId: "0193e0a0-0000-7000-8000-0000000000a5",
};
/** Filled in once the test has made the records; importers see the new values. */
export let real: Ids;
export let staffId: string;
export let documentId: string;

export function setRecords(records: { real: Ids; staffId: string; documentId: string }) {
  ({ real, staffId, documentId } = records);
}
