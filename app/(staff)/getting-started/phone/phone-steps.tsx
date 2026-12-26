"use client";

import { useState, type ReactNode } from "react";
import { Check, Compass, EllipsisVertical, Globe, Share, SquarePlus, ToggleRight } from "@/components/icons/icons";
import { SegmentedControl } from "@/components/controls/segmented-control";
import { Mark } from "@/components/getting-started/looks";

type Line = { title: string; more?: ReactNode; Icon: typeof Share };

/** What to tap, for the phone they are on; the other one is a tap away. `address` is where staff open the portal. */
export function PhoneSteps({ android, address }: { android: boolean; address: string | null }) {
  const [phone, setPhone] = useState(android ? "android" : "iphone");
  const where = address ? (
    <>
      Go to <a href={`${address}/`} className="break-all font-semibold text-text underline underline-offset-4">{address.replace(/^https?:\/\//, "")}</a>
    </>
  ) : undefined;
  const lines: Line[] =
    phone === "iphone"
      ? [
          { title: "On your phone, open the portal in Safari", more: where, Icon: Compass },
          { title: "Tap Share", more: "If you don’t see it, tap the three dots first.", Icon: Share },
          { title: "Tap “Add to Home Screen”", more: "Scroll down if you don’t see it.", Icon: SquarePlus },
          { title: "Leave “Open as Web App” on, then tap Add", more: "Then it opens full screen, like any other app.", Icon: ToggleRight },
        ]
      : [
          { title: "On your phone, open the portal in Chrome", more: where, Icon: Globe },
          { title: "Tap the three dots", Icon: EllipsisVertical },
          { title: "Tap “Add to Home screen”", more: "Scroll down if you don’t see it.", Icon: SquarePlus },
          { title: "Tap Install", more: "If it asks, choose Install, not a shortcut. Then it opens full screen, like any other app.", Icon: Check },
        ];
  return (
    <>
      <SegmentedControl
        label="Which phone"
        block
        selected={phone}
        onSelect={setPhone}
        segments={[
          { key: "iphone", label: "iPhone" },
          { key: "android", label: "Android" },
        ]}
      />
      <ol className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card" data-testid="phone-steps">
        {lines.map(({ title, more, Icon }, i) => (
          <li key={title} className="flex items-start gap-3 px-4 py-3.5">
            <Mark n={i + 1} done={false} now />
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold">{title}</p>
              {more ? <p className="text-sm text-text-muted">{more}</p> : null}
            </div>
            <Icon size={22} className="mt-0.5 shrink-0 text-text-muted" />
          </li>
        ))}
      </ol>
      <p className="text-base" data-testid="older-icon">
        <strong>Already have an older icon?</strong> It still works, but it opens with the browser’s bar. For full screen, {phone === "iphone" ? "delete the bookmark from your Home Screen" : "remove it from your home screen"}, then follow these steps again.
      </p>
    </>
  );
}
