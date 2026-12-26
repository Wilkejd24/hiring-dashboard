import { Chip } from "@/components/display/chip";
import { dayWords, type NextRow } from "@/data/communications/next";
import { List, Row } from "./rows";

/** What is still to make, soonest first (story 22.8). */
export function NextList({ title, rows, today, showOwner, empty }: { title: string; rows: NextRow[]; today: string; showOwner: boolean; empty?: string }) {
  if (rows.length === 0 && !empty) return null;
  return (
    <List title={title} testId="to-make" empty={rows.length === 0 ? empty : undefined}>
      {rows.map((r) => {
        const day = dayWords(r.day, today);
        return (
          <Row key={r.key} testId="next-row" href={r.href} title={r.title} line={r.what} owner={showOwner ? r.owner : undefined}>
            <Chip variant={day.tone}>{day.words}</Chip>
          </Row>
        );
      })}
    </List>
  );
}
