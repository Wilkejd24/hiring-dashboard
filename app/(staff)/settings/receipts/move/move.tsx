"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Card } from "@/app/ui/card";
import { Stepper } from "@/app/ui/stepper";
import type { CheckYear, PersonCheck, PersonCompare, PersonMoved, PortalChoice, SharedCheck, TakeBackCounts, YearTotals } from "@/src/access/receipts-move";
import { formatMiles } from "@/src/receipts/mileage";
import { formatCents } from "@/src/receipts/money";
import { NotABackup, openBackup, type Backup } from "@/src/receipts/move/backup";
import { hasRecords, matchPeople } from "@/src/receipts/move/match";
import { VERIFY_AT_ONCE, type OldPerson } from "@/src/receipts/move/wire";
import { Dialog, ErrorBox, inputClass, primaryButton, secondaryButton, useChanged, useUnsavedGuard } from "../../../roles/ui";
import { sendFile, sqlJs, step, StepFailed } from "./api";

const STEPS = ["Choose the backup", "Who is who", "Check", "Move", "Compare"];

type Chosen = { old: OldPerson; portal: PortalChoice };
type Checked = { shared: SharedCheck; people: (Chosen & { check: PersonCheck })[] };
type Compared = (Chosen & { moved: PersonMoved; compare: PersonCompare })[];
type Progress = { line: string; done: number; of: number };

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const message = (error: unknown) =>
  error instanceof StepFailed || error instanceof NotABackup ? error.message : "That didn't work. Try again; it carries on where it stopped.";

const request = (backup: Backup, c: Chosen) => JSON.stringify({ userId: c.portal.id, shared: backup.data.shared, person: c.old });

export function Move({ people, othersUse, counts, financeInUse }: { people: PortalChoice[]; othersUse: boolean; counts: TakeBackCounts; financeInUse: boolean }) {
  const router = useRouter();
  const [at, setAt] = useState(0);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [who, setWho] = useState<Record<string, string>>({});
  /** Who the portal took each person for by itself. */
  const [matched, setMatched] = useState(who);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [compared, setCompared] = useState<Compared | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  useUnsavedGuard(useChanged(who, matched) && (at === 1 || at === 2), "Discard who you chose for each person?");

  const withRecords = backup?.data.people.filter(hasRecords) ?? [];
  const chosen: Chosen[] = withRecords.flatMap((old) => {
    const portal = people.find((p) => p.id === who[old.id]);
    return portal ? [{ old, portal }] : [];
  });
  const doubled = chosen.filter((c, i) => chosen.findIndex((d) => d.portal.id === c.portal.id) !== i).map((c) => c.portal.name);

  async function run(label: string, work: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
      setProgress(null);
      // What can be taken back may have changed, also when a run stopped.
      router.refresh();
    }
  }

  const choose = (file: File) =>
    run("Reading the backup…", async () => {
      const opened = await openBackup(file, sqlJs);
      setBackup(opened);
      const found = matchPeople(opened.data.people, people);
      setWho(found);
      setMatched(found);
      setChecked(null);
      setCompared(null);
      setAt(1);
    });

  const check = () =>
    run("Checking…", async () => {
      const shared = await step<SharedCheck>("check-shared", JSON.stringify(backup!.data.shared));
      const out: Checked["people"] = [];
      for (const [i, c] of chosen.entries()) {
        setProgress({ line: `Checking ${c.old.name || c.portal.name}`, done: i, of: chosen.length });
        out.push({ ...c, check: await step<PersonCheck>("check-person", request(backup!, c)) });
      }
      setChecked({ shared, people: out });
      setAt(2);
    });

  const move = () => {
    setAt(3);
    return run("Moving…", async () => {
      setProgress({ line: "Moving the accounts and mileage rates", done: 0, of: 1 });
      await step("move-shared", JSON.stringify(backup!.data.shared));
      const out: Compared = [];
      for (const [i, c] of chosen.entries()) {
        const name = c.portal.name;
        const whose = `${name} (${i + 1} of ${chosen.length})`;
        const body = request(backup!, c);
        const { needed } = await step<{ needed: { fileId: string; slot: string; source: "original" | "readable" | "thumbnail" }[] }>("plan-files", body);
        // A file can have a smaller copy and a thumbnail: they are counted as the one file.
        const files = [...new Set(needed.map((c) => c.fileId))];
        for (const copy of needed) {
          const n = files.indexOf(copy.fileId);
          setProgress({ line: `${whose}: sending file ${n + 1} of ${files.length}`, done: n, of: files.length });
          await sendFile(copy.fileId, copy.slot, await backup!.read(copy.fileId, copy.source));
        }
        setProgress({ line: `${whose}: saving receipts and trips`, done: files.length, of: files.length || 1 });
        const moved = await step<PersonMoved>("move-person", body);
        const compare = await step<PersonCompare>("compare", body);
        out.push({ ...c, moved, compare });
      }
      // Every moved file opened again from the portal's storage.
      const ids = out.flatMap((p) => p.compare.fileIds.map((id) => ({ id, person: p })));
      for (let from = 0; from < ids.length; from += VERIFY_AT_ONCE) {
        setProgress({ line: `Opening the moved files: ${from} of ${ids.length}`, done: from, of: ids.length });
        const part = ids.slice(from, from + VERIFY_AT_ONCE);
        for (const person of new Set(part.map((p) => p.person))) {
          const { checked: seen, bad } = await step<{ checked: number; bad: number }>("verify", JSON.stringify(part.filter((p) => p.person === person).map((p) => p.id)));
          const wrong = bad + part.filter((p) => p.person === person).length - seen;
          if (wrong) {
            person.compare.same = false;
            person.compare.differences.push(`${count(wrong, "file")} didn't open as it was sent. Take the move back and move again.`);
          }
        }
      }
      setCompared(out);
      setAt(4);
    });
  };

  return (
    <>
      <Stepper stages={STEPS} current={at} label="Steps of the move" />
      {error ? <ErrorBox>{error}</ErrorBox> : null}

      {at === 0 ? (
        <Card title="Choose the backup">
          <div className="flex max-w-[60ch] flex-col gap-3">
            <p>In the old app, press Backup. It saves one zip file. Choose that file here.</p>
            <p className="text-sm text-text-muted">The file is opened on this computer. Passwords and sign-in links in it are never sent.</p>
            <input
              ref={fileInput}
              type="file"
              accept=".zip,application/zip"
              className="sr-only"
              aria-label="Backup file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void choose(file);
              }}
            />
            <button type="button" className={`${primaryButton} self-start`} disabled={!!busy} onClick={() => fileInput.current?.click()}>
              {busy || "Choose the backup file"}
            </button>
          </div>
        </Card>
      ) : null}

      {at === 1 && backup ? (
        <Card title="Who is who">
          <div className="flex max-w-[70ch] flex-col gap-3">
            <p>Choose who each person from the old app is in the portal. Their receipts and trips go to that person.</p>
            <ul className="flex flex-col">
              {withRecords.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-4 border-t border-divider py-3 first:border-t-0 max-[759px]:flex-col max-[759px]:items-stretch max-[759px]:gap-2">
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold">{p.name || p.email || "No name"}</span>
                    <span className="break-words text-sm text-text-muted">
                      {[p.email, count(p.receipts.length, "receipt"), count(p.trips.length, "trip")].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <select
                    className={`${inputClass} w-72 max-w-full max-[759px]:w-full`}
                    aria-label={`${p.name || p.email || "No name"} is`}
                    value={who[p.id] ?? ""}
                    onChange={(e) => setWho({ ...who, [p.id]: e.target.value })}
                  >
                    <option value="">Leave out for now</option>
                    {people.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.email}){u.active ? "" : ", can't sign in"}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
            {withRecords.length === 0 ? <p>This backup has no receipts or trips.</p> : null}
            {doubled.length ? <p className="text-sm font-semibold">{doubled.join(", ")} is chosen more than once. Both people’s records will go to them.</p> : null}
            <Buttons busy={busy} progress={progress} back={() => setAt(0)} next="Check before moving" disabled={!chosen.length} onNext={check} />
          </div>
        </Card>
      ) : null}

      {at === 2 && checked ? (
        <>
          <Card title="Check before moving">
            <div className="flex max-w-[60ch] flex-col gap-2">
              <p>Nothing has been moved yet. This is what will happen.</p>
              <p>
                {checked.shared.accounts || checked.shared.rates || checked.shared.church
                  ? `Also added, because the portal doesn’t have them: ${[count(checked.shared.accounts, "account"), count(checked.shared.rates, "mileage rate"), ...(checked.shared.church ? ["the church’s address"] : [])].join(", ")}. What the portal already has stays as it is.`
                  : "The portal already has the accounts and mileage rates."}
              </p>
              <Problems list={checked.shared.problems} />
            </div>
          </Card>
          {checked.people.map((p) => (
            <Card key={p.old.id} title={p.portal.name}>
              <div className="flex flex-col gap-3">
                <p className="text-sm text-text-muted">From {p.old.name || p.old.email} in the old app.</p>
                <p className="font-semibold">
                  Adds {count(p.check.adds.receipts, "receipt")}, {count(p.check.adds.files, "file")}, {count(p.check.adds.trips, "trip")} and {count(p.check.adds.usualTrips, "usual trip")}.
                </p>
                {p.check.already.receipts || p.check.already.trips ? (
                  <p>
                    Already in the portal and left as they are: {count(p.check.already.receipts, "receipt")}, {count(p.check.already.trips, "trip")}.
                  </p>
                ) : null}
                {p.check.emptyDrafts ? <p>{count(p.check.emptyDrafts, "empty, unfinished upload")} will be left behind.</p> : null}
                <div className="flex flex-wrap gap-4">
                  {p.check.years.map((y) => (
                    <div key={y.year} className="w-72 max-w-full">
                      <Totals caption={y.year} columns={[["In the backup", y]]} />
                      <Becomes year={y} financeInUse={financeInUse} />
                    </div>
                  ))}
                </div>
                <Problems list={p.check.problems} />
              </div>
            </Card>
          ))}
          <Buttons busy={busy} progress={progress} back={() => setAt(1)} next="Move now" disabled={false} onNext={move} />
        </>
      ) : null}

      {at === 3 ? (
        <Card title="Moving">
          <div className="flex max-w-[60ch] flex-col gap-3">
            {busy ? (
              <>
                <ProgressLine progress={progress} />
                <p className="text-sm text-text-muted">You can close this page. To carry on later, come back and choose the same backup file.</p>
              </>
            ) : (
              <>
                <p>The move stopped. What was already moved is safe. Carry on from where it stopped.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={primaryButton} onClick={move}>
                    Carry on
                  </button>
                  <button type="button" className={secondaryButton} onClick={() => setAt(2)}>
                    Back
                  </button>
                </div>
              </>
            )}
          </div>
        </Card>
      ) : null}

      {at === 4 && compared ? (
        <>
          <Card title="Compare">
            <div className="flex max-w-[60ch] flex-col gap-2" role="status">
              {compared.every((p) => p.compare.same) ? (
                <p className="font-semibold">Everything is the same: the old app and the portal match, and every file opens.</p>
              ) : (
                <p className="font-semibold">Something is not the same. It is named below.</p>
              )}
              {withRecords.length > chosen.length ? <p>{count(withRecords.length - chosen.length, "person", "people")} left out for now. Choose the same backup again to move them.</p> : null}
            </div>
          </Card>
          {compared.map((p) => (
            <Card key={p.old.id} title={p.portal.name}>
              <div className="flex flex-col gap-3">
                <p>
                  Added {count(p.moved.receipts, "receipt")}, {count(p.moved.files, "file")}, {count(p.moved.trips, "trip")} and {count(p.moved.usualTrips, "usual trip")}.
                </p>
                <div className="flex flex-wrap gap-4">
                  {p.compare.years.map((y) => (
                    <div key={y.year} className="w-80 max-w-full">
                      <Totals
                        caption={y.year}
                        columns={[
                          ["Old app", y.old],
                          ["Portal", y.new],
                        ]}
                      />
                    </div>
                  ))}
                </div>
                {p.compare.same ? <p className="text-sm text-text-muted">The same.</p> : <Problems title="Not the same" list={p.compare.differences} />}
                <Problems list={p.moved.problems} />
              </div>
            </Card>
          ))}
          <button
            type="button"
            className={`${secondaryButton} self-start`}
            onClick={() => {
              setBackup(null);
              setChecked(null);
              setCompared(null);
              setAt(0);
            }}
          >
            Start again
          </button>
        </>
      ) : null}

      {at !== 3 || !busy ? (
        <TakeBack
          othersUse={othersUse}
          counts={counts}
          onDone={() => {
            setChecked(null);
            setCompared(null);
            setAt(backup ? 1 : 0);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

function ProgressLine({ progress }: { progress: Progress | null }) {
  return (
    <div role="status" className="flex flex-col gap-2">
      <p className="font-semibold tabular-nums">{progress?.line ?? "Working…"}</p>
      <div role="progressbar" aria-label="How far along" aria-valuemin={0} aria-valuemax={progress?.of || 1} aria-valuenow={progress?.done ?? 0} className="h-2 overflow-hidden rounded-full bg-divider">
        <div className="h-full bg-accent" style={{ width: `${progress?.of ? (100 * progress.done) / progress.of : 0}%` }} />
      </div>
    </div>
  );
}

function Buttons({ busy, progress, back, next, disabled, onNext }: { busy: string; progress: Progress | null; back: () => void; next: string; disabled: boolean; onNext: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      {busy && progress ? <ProgressLine progress={progress} /> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primaryButton} disabled={disabled || !!busy} onClick={onNext}>
          {busy || next}
        </button>
        <button type="button" className={secondaryButton} disabled={!!busy} onClick={back}>
          Back
        </button>
      </div>
    </div>
  );
}

const ROWS: [string, (t: YearTotals) => string][] = [
  ["Receipts", (t) => t.receipts.toLocaleString("en-US")],
  ["Total", (t) => formatCents(t.cents)],
  ["Trips", (t) => t.trips.toLocaleString("en-US")],
  ["Miles", (t) => formatMiles(t.miles)],
  ["Files", (t) => t.files.toLocaleString("en-US")],
];

/** One year: a row for each thing counted, a column for each side. A difference is marked in words and weight. */
function Totals({ caption, columns }: { caption: string; columns: [string, YearTotals][] }) {
  return (
    <table className="w-full border-collapse text-sm tabular-nums">
      <caption className="pb-1 text-left font-semibold">{caption}</caption>
      <thead>
        <tr className="border-b border-divider text-text-muted">
          <th scope="col" className="py-1 text-left font-semibold">
            <span className="sr-only">What</span>
          </th>
          {columns.map(([name]) => (
            <th key={name} scope="col" className="py-1 text-right font-semibold">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ROWS.map(([label, show]) => {
          const differs = columns.length > 1 && show(columns[0]![1]) !== show(columns[1]![1]);
          return (
            <tr key={label} className="border-b border-divider">
              <th scope="row" className="py-1 text-left font-normal">
                {label}
                {differs ? <span className="font-semibold"> (not the same)</span> : null}
              </th>
              {columns.map(([name, totals]) => (
                <td key={name} className={`py-1 text-right ${differs ? "font-semibold" : ""}`}>
                  {show(totals)}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Story 21.10: while Finance is not in use, what was finished counts as handed in. */
function Becomes({ year, financeInUse }: { year: CheckYear; financeInUse: boolean }) {
  const receipts = [
    year.toHandIn && `${year.toHandIn} to hand in`,
    year.drafts && count(year.drafts, "draft"),
    financeInUse && year.handedIn && `${year.handedIn} handed in`,
    financeInUse && year.paidBack && `${year.paidBack} paid back`,
    financeInUse && year.done && `${year.done} done`,
    !financeInUse && year.handedIn + year.paidBack + year.done && `${year.handedIn + year.paidBack + year.done} handed in`,
  ].filter(Boolean);
  const trips = [year.tripsHandedIn && `${year.tripsHandedIn} handed in`, year.tripsToHandIn && `${year.tripsToHandIn} to hand in`].filter(Boolean);
  if (!receipts.length && !trips.length) return null;
  return (
    <p className="pt-1 text-sm text-text-muted">
      {receipts.length ? `Receipts added: ${receipts.join(", ")}. ` : ""}
      {trips.length ? `Trips added: ${trips.join(", ")}.` : ""}
    </p>
  );
}

function Problems({ list, title = "Worth knowing" }: { list: string[]; title?: string }) {
  if (!list.length) return null;
  return (
    <div className="text-sm">
      <p className="font-semibold">{title}</p>
      <ul className="max-h-60 list-disc overflow-y-auto pl-5" tabIndex={0} aria-label={title}>
        {list.map((line, i) => (
          <li key={i} className="break-words">
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

function TakeBack({ othersUse, counts, onDone }: { othersUse: boolean; counts: TakeBackCounts; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const removable = counts.receipts + counts.trips + counts.usualTrips;
  if (!removable && !counts.kept && !counts.setup && !result) return null;
  const what = (c: TakeBackCounts) => `${count(c.receipts, "receipt")}, ${count(c.trips, "trip")} and ${count(c.usualTrips, "usual trip")}`;

  async function takeBack() {
    setPending(true);
    setError("");
    try {
      const done = await step<TakeBackCounts>("take-back");
      setResult(`Taken back: ${what(done)} were removed, with their files.${done.kept ? ` ${done.kept} changed since were kept.` : ""}`);
      setAsking(false);
      onDone();
    } catch (e) {
      setError(message(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card title="Take it back">
      <div className="flex max-w-[60ch] flex-col items-start gap-3">
        {result ? <p role="status">{result}</p> : null}
        {othersUse ? (
          <p>People besides the admins have Receipts now, so the move can’t be taken back.</p>
        ) : removable || counts.setup ? (
          <>
            <p>
              Removes what was moved and nobody has changed or handed in since: {what(counts)}, with their files.{counts.kept ? ` ${counts.kept} changed since stay.` : ""}
            </p>
            <button type="button" className={secondaryButton} onClick={() => setAsking(true)}>
              Take it back
            </button>
          </>
        ) : counts.kept ? (
          <p>Everything moved has been changed or handed in since, so it stays.</p>
        ) : null}
      </div>
      <Dialog open={asking} onClose={() => (pending ? undefined : setAsking(false))} title="Take the move back?">
        <div className="flex flex-col gap-3">
          <p>
            This removes {what(counts)} from the portal, with their files.{counts.kept ? ` ${counts.kept} changed since stay.` : ""} The old app keeps everything.
          </p>
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={secondaryButton} disabled={pending} onClick={() => setAsking(false)}>
              Keep it
            </button>
            <button type="button" className={primaryButton} disabled={pending} onClick={takeBack}>
              {pending ? "Removing…" : "Remove it"}
            </button>
          </div>
        </div>
      </Dialog>
    </Card>
  );
}
