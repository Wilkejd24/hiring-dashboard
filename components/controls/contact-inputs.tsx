"use client";

import { useState, type InputHTMLAttributes } from "react";
import { normalizeEmail, emailError } from "@/data/core/email-format";
import { formatPhone, formatPhoneInput, phoneError } from "@/data/core/phone-format";

type Base = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange" | "onBlur"> & {
  /** Controlled: the text shown. Leave out (with `defaultValue`) and the field keeps its own text. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Called with the inline message on blur (null when fine), and with null once the text becomes valid. Never on every keystroke. */
  onCheck?: (message: string | null) => void;
};

/**
 * A US phone field: formats as the user types ((555) 123-4567), accepts pasted "+1 555.123.4567",
 * checks on blur. The server stores E.164 (data/core/phone.ts).
 */
export function PhoneInput({ value, defaultValue, onValueChange, onCheck, required, ...rest }: Base) {
  const [own, setOwn] = useState(() => formatPhone(defaultValue ?? ""));
  const shown = value ?? own;
  return (
    <input
      {...rest}
      type="tel"
      inputMode="tel"
      autoComplete={rest.autoComplete ?? "tel"}
      required={required}
      maxLength={undefined}
      value={shown}
      onChange={(e) => {
        const next = formatPhoneInput(e.target.value);
        setOwn(next);
        onValueChange?.(next);
        if (onCheck && phoneError(next, required) === null) onCheck(null);
      }}
      onBlur={() => onCheck?.(phoneError(shown, required))}
    />
  );
}

/** An email field: trims and lowercases when you leave it, checks on blur. */
export function EmailInput({ value, defaultValue, onValueChange, onCheck, required, ...rest }: Base) {
  const [own, setOwn] = useState(defaultValue ?? "");
  const shown = value ?? own;
  return (
    <input
      {...rest}
      type="email"
      inputMode="email"
      autoComplete={rest.autoComplete ?? "email"}
      autoCapitalize="off"
      spellCheck={false}
      required={required}
      value={shown}
      onChange={(e) => {
        const next = e.target.value;
        setOwn(next);
        onValueChange?.(next);
        if (onCheck && emailError(next, required) === null) onCheck(null);
      }}
      onBlur={() => {
        const next = normalizeEmail(shown);
        if (next !== shown) {
          setOwn(next);
          onValueChange?.(next);
        }
        onCheck?.(emailError(next, required));
      }}
    />
  );
}
