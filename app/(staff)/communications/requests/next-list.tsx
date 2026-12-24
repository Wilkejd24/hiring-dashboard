"use client";

import { Chip } from "@/app/ui/chip";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import { dayWords, type NextRow } from "@/src/communications/next";
import { ErrorBox } from "../../roles/ui";
import { markReadyAction } from "../actions";
import { useSave } from "../use-save";
import { List, Row } from "./rows";

/** What to do next, soonest first (story 22.8). */
export function NextList({ title, rows, today, showOwner, empty }: { title: string; rows: NextRow[]; today: string; showOwner: boolean; empty?: string }) {
  const { save, pending, error } = useSave();
  if (rows.length === 0 && !empty) return null;
  return (
    <List title={title} testId="next-to-do" empty={rows.length === 0 ? empty : undefined} note={error ? <ErrorBox>{error.message}</ErrorBox> : null}>
      {rows.map((r) => {
        const day = dayWords(r.day, today);
        const { place } = r;
        return (
          <Row key={r.key} testId="next-row" href={r.href} title={r.title} line={[r.what, r.more > 0 ? `${r.more} more after this` : ""].filter(Boolean).join(" · ")} owner={showOwner ? r.owner : undefined}>
            <Chip variant={day.tone}>{day.words}</Chip>
            {place ? (
              <button type="button" disabled={pending} className={button({ variant: "secondary", size: "sm" })} onClick={() => save(() => markReadyAction(place.id, place.version), "Marked ready")}>
                Mark ready
                <span className="sr-only">
                  : {r.title}, {r.what}
                </span>
              </button>
            ) : (
              <Link href={r.href} className={button({ variant: "secondary", size: "sm" })}>
                Open
                <span className="sr-only">
                  : {r.title}, {r.what}
                </span>
              </Link>
            )}
          </Row>
        );
      })}
    </List>
  );
}
