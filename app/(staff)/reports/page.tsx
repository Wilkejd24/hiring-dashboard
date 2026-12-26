import Link from "@/components/controls/link";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getReport } from "@/data/access/reports";
import { PURGE_STARTS_ON, RETENTION_PERIOD_LABEL } from "@/data/hiring/retention";
import { requireStaffSession } from "@/data/identity/session";
import { Card } from "@/components/display/card";
import { input, link, button } from "@/components/controls/styles";
import { formatChurchDate, formatUtcDay } from "@/components/formatting/format";
import { Refused } from "@/components/display/refused";

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** The number, with a small bar showing its share of the largest in its column. */
function Count({ n, of }: { n: number; of: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="w-7 shrink-0 text-right tabular-nums">{n}</span>
      <span aria-hidden="true" className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-sunken max-[759px]:hidden">
        <span className="block h-full bg-accent" style={{ width: `${of > 0 ? Math.round((n / of) * 100) : 0}%` }} />
      </span>
    </span>
  );
}

function Table({ head, rows, testId }: { head: string[]; rows: React.ReactNode[][]; testId: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid={testId}>
        <thead>
          <tr className="border-b border-divider text-[13px] text-text-muted">
            {head.map((h) => (
              <th key={h} scope="col" className="px-5 py-2.5 font-semibold max-[759px]:px-2 max-[759px]:first:pl-4">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-divider">
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} className={`px-5 py-2.5 tabular-nums max-[759px]:px-2 max-[759px]:first:pl-4 ${j === 0 ? "break-words font-semibold" : ""}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Nothing = ({ text }: { text: string }) => <p className="m-0 px-5 py-4 text-sm text-text-muted max-[759px]:px-4">{text}</p>;

/** Story 16.10: one page of simple reports. Counts only, no candidate names. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const staff = await requireStaffSession();
  let data: Awaited<ReturnType<typeof getReport>>;
  try {
    data = await getReport(actorFromSession(staff), { roleId: one(params.role), from: one(params.from), to: one(params.to) });
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const { filter, report } = data;
  const filtered = Boolean(filter.roleId || filter.from || filter.to);
  const most = (list: number[]) => Math.max(0, ...list);
  const averageFill = report.filled.length ? Math.round(report.filled.reduce((sum, r) => sum + r.days, 0) / report.filled.length) : null;
  const field = `${input} min-h-11`;

  return (
    <section className="flex flex-col gap-4">
      <div>
        <p className="m-0 text-sm">
          <Link href="/roles" className={link}>
            Roles
          </Link>
        </p>
        <h1>Reports</h1>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold max-[759px]:w-full">
          Role
          <select name="role" defaultValue={filter.roleId ?? ""} key={filter.roleId ?? ""} className={field}>
            <option value="">All roles</option>
            {report.roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          From
          <input type="date" name="from" defaultValue={filter.from ?? ""} key={filter.from ?? ""} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          To
          <input type="date" name="to" defaultValue={filter.to ?? ""} key={filter.to ?? ""} className={field} />
        </label>
        <button type="submit" className={button({ variant: "secondary" })}>
          Show
        </button>
        {filtered ? (
          <Link href="/reports" className={`${link} py-2.5 text-sm`}>
            Clear
          </Link>
        ) : null}
      </form>

      <p className="m-0 max-w-prose text-sm text-text-muted" data-testid="report-period">
        {report.earliest ? `These numbers come from records still on file, the oldest added ${formatChurchDate(report.earliest)}. ` : "No candidate records are on file yet. "}
        Records are deleted {RETENTION_PERIOD_LABEL} after a role ends, starting {formatUtcDay(PURGE_STARTS_ON)}. Deleted candidates drop out of these numbers; hired people stay. Archived candidates are not counted.
      </p>

      <Card title="Time to fill" bodyClassName="p-0">
        {report.filled.length === 0 ? (
          <Nothing text="No role was filled in this period." />
        ) : (
          <>
            <Table
              testId="report-filled"
              head={["Role", "Opened", "Filled", "Days"]}
              rows={report.filled.map((r) => [r.title, formatChurchDate(r.openedOn), formatChurchDate(r.filledOn), r.days])}
            />
            <p className="m-0 border-t border-divider px-5 py-2.5 text-sm max-[759px]:px-4">
              Average: <b className="tabular-nums">{averageFill}</b> {averageFill === 1 ? "day" : "days"}
            </p>
          </>
        )}
      </Card>

      <Card title="Where candidates came from" bodyClassName="p-0">
        {report.sources.length === 0 ? (
          <Nothing text="No candidates were added in this period." />
        ) : (
          <>
            <Table
              testId="report-sources"
              head={["Source", "Candidates", "Interviewed", "Hired"]}
              rows={report.sources.map((s) => [
                s.source,
                <Count key="a" n={s.applicants} of={most(report.sources.map((r) => r.applicants))} />,
                s.interviewed,
                s.hired,
              ])}
            />
            <p className="m-0 border-t border-divider px-5 py-2.5 text-[13px] text-text-muted max-[759px]:px-4">Interviewed means an interview was booked in this dashboard.</p>
          </>
        )}
      </Card>

      <Card title="Stages" bodyClassName="p-0">
        {report.stages.length === 0 ? (
          <Nothing text="No candidates were added in this period." />
        ) : (
          <>
            <Table
              testId="report-stages"
              head={["Stage", "Reached", "Average days", "There now"]}
              rows={report.stages.map((s) => [s.name, <Count key="r" n={s.reached} of={most(report.stages.map((r) => r.reached))} />, s.averageDays ?? "–", s.still])}
            />
            <p className="m-0 border-t border-divider px-5 py-2.5 text-[13px] text-text-muted max-[759px]:px-4">
              Average days counts candidates who have left the stage. {filter.roleId ? "" : "Stages with the same name in different roles are counted together."}
            </p>
          </>
        )}
      </Card>
      <p className="m-0 text-[13px] text-text-muted">The date range picks candidates by the day they were added, and filled roles by the day they were filled.</p>
    </section>
  );
}
