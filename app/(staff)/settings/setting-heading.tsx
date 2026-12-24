import type { ReactNode } from "react";

/** A module setting's own name and the line under it; the module's title is above (`settings-frame.tsx`). */
export function SettingHeading({ name, children }: { name: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="m-0 break-words">{name}</h2>
      {children ? <p className="m-0 max-w-[60ch] text-base">{children}</p> : null}
    </div>
  );
}
