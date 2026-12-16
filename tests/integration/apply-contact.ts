/** Story 15.1: the contact fields the public form now requires (made-up values), for tests that post an application. */
export const APPLY_CONTACT = {
  phone: "(630) 555-0100",
  addressLine1: "100 Example Street",
  addressCity: "Springfield",
  addressState: "IL",
  addressPostalCode: "62701",
} as const;

/** Story 15.1: the form's first and last name for a full name ("Ada Grace Lovelace" gives "Ada" and "Grace Lovelace"). */
export function splitName(name: string): { firstName: string; lastName: string } {
  const [firstName = "", ...rest] = name.trim().split(/\s+/);
  return { firstName, lastName: rest.join(" ") };
}
