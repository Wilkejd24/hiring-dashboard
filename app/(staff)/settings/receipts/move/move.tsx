"use client";

// The wizard that moves the old Receipts app's records into the portal: what it holds and what each press does.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Stepper } from "@/components/display/stepper";
import type { PersonCheck, PersonCompare, PersonMoved, PortalChoice, SharedCheck, TakeBackCounts } from "@/data/access/receipts-move";
import { openBackup, type Backup } from "@/data/receipts/move/backup";
import { hasRecords, matchPeople } from "@/data/receipts/move/match";
import { VERIFY_AT_ONCE } from "@/data/receipts/move/wire";
import { ErrorBox } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { sendFile, sqlJs, step } from "./api";
import { CheckStep } from "./check-step";
import { ChooseBackupStep } from "./choose-backup-step";
import { CompareStep } from "./compare-step";
import type { Checked, Chosen, Compared, Progress } from "./move-types";
import { count, message } from "./move-wording";
import { MovingStep } from "./moving-step";
import { TakeBack } from "./take-back";
import { WhoIsWhoStep } from "./who-is-who-step";

const STEPS = ["Choose the backup", "Who is who", "Check", "Move", "Compare"];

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

      {at === 0 ? <ChooseBackupStep busy={busy} onChoose={choose} /> : null}

      {at === 1 && backup ? (
        <WhoIsWhoStep withRecords={withRecords} people={people} who={who} onWho={setWho} doubled={doubled} busy={busy} progress={progress} back={() => setAt(0)} disabled={!chosen.length} onNext={check} />
      ) : null}

      {at === 2 && checked ? <CheckStep checked={checked} financeInUse={financeInUse} busy={busy} progress={progress} back={() => setAt(1)} onNext={move} /> : null}

      {at === 3 ? <MovingStep busy={busy} progress={progress} onCarryOn={move} back={() => setAt(2)} /> : null}

      {at === 4 && compared ? (
        <CompareStep
          compared={compared}
          withRecords={withRecords.length}
          chosen={chosen.length}
          onStartAgain={() => {
            setBackup(null);
            setChecked(null);
            setCompared(null);
            setAt(0);
          }}
        />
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
