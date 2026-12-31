/** The job listing values as the Application step's form holds them, and how they are read from the fields. */

/** The card's fields as the form holds them. */
export type Listing = {
  takesApplications: boolean;
  publicDescription: string;
  department: string;
  location: string;
  employmentType: string;
  listingHook: string;
  cardPhoto: string;
  applyBy: string;
  payMin: string;
  payMax: string;
  payUnit: string;
  profileFile: string;
};

export function read(formData: FormData): Listing {
  const text = (name: string) => String(formData.get(name) ?? "");
  return {
    takesApplications: formData.get("takesApplications") === "on",
    publicDescription: text("publicDescription"),
    department: text("department"),
    location: text("location"),
    employmentType: text("employmentType"),
    listingHook: text("listingHook"),
    cardPhoto: text("cardPhoto"),
    applyBy: text("applyBy"),
    payMin: text("payMin"),
    payMax: text("payMax"),
    payUnit: text("payUnit"),
    profileFile: text("profileFile"),
  };
}

/** The saved values of the card, as one comparable string (dirty check and "nothing changed" check). */
export function snapshot(formData: FormData): string {
  return JSON.stringify(read(formData));
}

/** An amount as the form shows it: whole dollars bare, otherwise two decimals; blank when unset. */
export function payText(value: number | null): string {
  return value == null ? "" : Number.isInteger(value) ? String(value) : value.toFixed(2);
}
