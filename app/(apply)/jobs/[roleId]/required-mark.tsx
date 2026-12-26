// The "*" beside the label of a field that must be filled in.

/** A "*" for a required field; hidden from screen readers, which hear `required`. */
export function Required() {
  return (
    <span aria-hidden="true" className="text-danger-text">
      {" "}
      *
    </span>
  );
}
