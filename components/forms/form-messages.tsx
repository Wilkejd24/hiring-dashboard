"use client";

import { TriangleAlert } from "@/components/icons/icons";

// What a form says when something is refused: under one field, or above the form.

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 flex items-start gap-1.5 text-[13px] font-semibold text-danger-text">
      <TriangleAlert size={14} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

export function ErrorBox({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-(--radius-lg) border border-danger-text/20 bg-danger-bg px-3 py-2.5 text-sm text-danger-text"
    >
      <TriangleAlert size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
