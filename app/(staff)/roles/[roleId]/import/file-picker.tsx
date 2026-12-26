/** A box to drop one file on, or to choose it from. */
import { useRef, useState, type DragEvent } from "react";

export function FilePicker({
  label,
  hint,
  accept,
  testId,
  onFile,
  chosen,
}: {
  label: string;
  hint: string;
  accept: string;
  testId: string;
  onFile: (file: File | undefined) => void;
  chosen: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    onFile(e.dataTransfer.files[0]);
  };
  return (
    <div
      className={`rounded-(--radius-lg) border-2 border-dashed px-3 py-4 text-center text-sm text-text-muted ${dragging ? "border-brand bg-accent-soft" : "border-border-strong bg-surface-subtle"}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      data-testid={`${testId}-drop`}
    >
      {label}{" "}
      <button type="button" className="font-semibold text-text underline underline-offset-4" onClick={() => input.current?.click()}>
        choose a file
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        data-testid={`${testId}-input`}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          onFile(f);
        }}
      />
      <br />
      <span className="text-[13px] font-semibold">{hint}</span>
      {chosen ? <div className="mt-2 text-sm text-text">{chosen}</div> : null}
    </div>
  );
}
