"use client";

import { useSyncExternalStore } from "react";
import type { Appearance } from "@/data/core/appearance";
import { setAppearanceAction } from "@/app/(staff)/appearance-action";

/** The choice made since the page was loaded, ahead of the one the server read from the cookie. */
let chosen: Appearance | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const remember = (value: Appearance) => {
  chosen = value;
  listeners.forEach((listener) => listener());
};

export function useAppearance(fromServer: Appearance): Appearance {
  return useSyncExternalStore(subscribe, () => chosen ?? fromServer, () => fromServer);
}

const CHOICES: { value: Appearance; label: string }[] = [
  { value: "device", label: "Same as my device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Story 19.11: in the user menu. The page changes at once; the cookie keeps it for the next visit. */
export function AppearanceChoice({ fromServer }: { fromServer: Appearance }) {
  const appearance = useAppearance(fromServer);
  const choose = (value: Appearance) => {
    remember(value);
    // Not kept: the page still looks as chosen until it is loaded again.
    setAppearanceAction(value).catch(() => {});
  };
  return (
    <fieldset className="mx-0 mb-3 mt-0 min-w-0 border-0 border-t border-divider p-0 pt-3" data-testid="appearance">
      <legend className="sr-only">Light or dark</legend>
      <p aria-hidden="true" className="m-0 mb-1 px-2 text-[13px] font-semibold text-text-muted">
        Light or dark
      </p>
      {CHOICES.map(({ value, label }) => (
        <label key={value} className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-(--radius) px-2 text-sm font-semibold text-text hover:bg-surface-subtle max-[759px]:min-h-11">
          <input type="radio" name="appearance" value={value} checked={appearance === value} onChange={() => choose(value)} className="size-4 shrink-0 accent-(--accent-ink)" />
          <span className="whitespace-nowrap">{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
