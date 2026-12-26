// The message under a form field the applicant has to fix.

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 border-l-4 border-danger-solid pl-2 text-sm font-semibold text-text">
      {message}
    </p>
  );
}
