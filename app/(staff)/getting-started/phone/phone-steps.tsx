"use client";

import { useState, type ReactNode } from "react";
import { Check, Compass, EllipsisVertical, Globe, Share, SquarePlus, ToggleLeft } from "@/app/ui/icons";
import { SegmentedControl } from "@/app/ui/segmented-control";
import { Mark } from "../looks";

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
          { title: "Turn off “Open as Web App” if it’s there, then tap Add", more: "So the link we email you signs in the icon too.", Icon: ToggleLeft },
        ]
      : [
          { title: "On your phone, open the portal in Chrome", more: where, Icon: Globe },
          { title: "Tap the three dots", Icon: EllipsisVertical },
          { title: "Tap “Add to Home screen”", more: "Scroll down if you don’t see it.", Icon: SquarePlus },
          { title: "Follow what it asks", Icon: Check },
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
    </>
  );
}
