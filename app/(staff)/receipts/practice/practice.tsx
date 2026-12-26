"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Check, Plus } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import type { ReceiptListRow } from "@/data/access/receipts-add";
import { ok } from "@/data/core/result";
import type { StepKey } from "@/data/core/getting-started-model";
import { finishStepAction } from "../../getting-started/actions";
import { darkButton, plainButton, quietButton } from "@/components/getting-started/looks";
import { Dialog } from "@/components/dialogs/dialog";
import { ListHeader } from "../(mine)/list-header";
import { ReceiptList } from "../(mine)/receipt-list";
import { CheckReceipt } from "../(mine)/check/[id]/check-form";
import { AddReceipt, quickAdd, type AddPractice } from "@/components/receipts/add-receipt";
import { CreatePdf } from "../hand-in/create-pdf";
import { HandIn } from "../hand-in/hand-in";
import { TripForm } from "../mileage/trip-form";
import { ByScreen, PracticeFrame } from "./frame";
import { sampleDay, sampleHandIn, sampleMileage, samplePicture, samplePlaces, sampleReceipt, sampleTrip, savedRow } from "./sample";

/**
 * Story 19.10: practice on the app's own screens with a made-up receipt and trip. All of it lives in this component's
 * state: the screens are given what to do instead of saving, so nothing of it reaches the server. The one thing written
 * is that the step was done. Reloading starts the step again.
 */

export type PracticeStep = Exclude<StepKey, "phone">;
type Next = { title: string; href: string } | null;

/** Where Stop, Cancel and Later go. */
const HOME = "/";

export function Practice({ step, today, next, financeInUse }: { step: PracticeStep; today: string; next: Next; financeInUse: boolean }) {
  const [finished, setFinished] = useState(false);
  const [kept, setKept] = useState(true);
  const finish = () => {
    setFinished(true);
    finishStepAction(step).then(setKept, () => setKept(false));
  };
  const Screen = SCREENS[step];
  return <Screen today={today} financeInUse={financeInUse} onDone={finish} sheet={finished ? <Finished step={step} next={next} kept={kept} financeInUse={financeInUse} /> : null} />;
}

type ScreenProps = { today: string; onDone: () => void; sheet: ReactNode; financeInUse: boolean };

/** The + of the phone's bar; it can only be pressed when the step is about it. */
function PracticePlus({ practice }: { practice?: AddPractice }) {
  const label = <Plus size={26} />;
  return practice ? (
    <AddReceipt userId="" ids="quick" practice={practice} ariaLabel="Add a receipt or trip" className={quickAdd} label={label} />
  ) : (
    <button type="button" disabled aria-label="Add a receipt or trip" className={quickAdd}>
      {label}
    </button>
  );
}

function List({ rows, add, financeInUse }: { rows: ReceiptListRow[]; add: AddPractice; financeInUse: boolean }) {
  return (
    <section className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <ListHeader userId="" practice={add} />
      <ReceiptList rows={rows} userId="" financeInUse={financeInUse} practice />
      <PracticePlus practice={add} />
    </section>
  );
}

function ReceiptScreen({ today, onDone, sheet, financeInUse }: ScreenProps) {
  const [at, setAt] = useState(1);
  const [row, setRow] = useState<ReceiptListRow | null>(null);
  const day = sampleDay(today);
  const add: AddPractice = { hint: "Now “Take a photo of a receipt”. In practice the camera stays closed: we use a photo of ours.", onPhoto: () => setAt(2) };
  return (
    <PracticeFrame
      at={at}
      of={3}
      reveal={at === 2}
      stop={HOME}
      ring={at === 1 ? ['[data-guide="quick-add"]', '[data-guide="add"]', '[data-guide="photo"]'] : at === 2 ? ['[data-guide="account"]', ':not(:has([data-guide="account"])) > [data-guide="save"]'] : []}
      instruction={
        at === 1 ? (
          <ByScreen phone="Tap the + to add a receipt." laptop="Press Add a receipt." />
        ) : at === 2 ? (
          "We read the photo for you. Choose an account, then Save."
        ) : (
          "There it is, waiting to be handed in."
        )
      }
    >
      {at === 2 ? (
        <>
          <CheckReceipt
            financeInUse={financeInUse}
            view={sampleReceipt(day)}
            userId=""
            practice={{
              srcOf: () => samplePicture(day),
              back: HOME,
              onSave: (input) => {
                setRow(savedRow(input, day));
                setAt(3);
                onDone();
              },
            }}
          />
          <PracticePlus />
        </>
      ) : (
        // With the receipt in it the list is there to be seen; its actions would go to the server.
        <div inert={at === 3}>
          <List rows={row ? [row] : []} add={add} financeInUse={financeInUse} />
        </div>
      )}
      {sheet}
    </PracticeFrame>
  );
}

function TripScreen({ today, onDone, sheet, financeInUse }: ScreenProps) {
  const [at, setAt] = useState(1);
  const search = async (q: string) => ok(samplePlaces.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())));
  return (
    <PracticeFrame
      at={at}
      of={2}
      stop={HOME}
      ring={at === 1 ? ['[data-guide="quick-add"]', '[data-guide="log-trip"]', '[data-guide="trip"]'] : ['[data-guide="save-trip"]']}
      instruction={at === 1 ? <ByScreen phone="Tap the +, then Log a trip." laptop="Press Log a trip." /> : "Where you drove and why. Then Save trip."}
    >
      {at === 1 ? (
        <List rows={[]} add={{ hint: "Now “Log a trip”.", onTrip: () => setAt(2) }} financeInUse={financeInUse} />
      ) : (
        <TripForm data={sampleMileage(today)} practice={{ start: sampleTrip, back: HOME, search, route: async () => ok({ miles: Number(sampleTrip.miles) }), onSave: onDone }} />
      )}
      {sheet}
    </PracticeFrame>
  );
}

function HandInScreen({ today, onDone, sheet, financeInUse }: ScreenProps) {
  const [at, setAt] = useState(1);
  const sample = sampleHandIn(sampleDay(today));
  const data = at === 1 ? sample : { ...sample, receipts: [], trips: [] };
  const press = financeInUse ? "Hand in" : "Create PDF";
  const practice = {
    back: HOME,
    onDone: () => {
      setAt(2);
      onDone();
    },
  };
  return (
    <PracticeFrame
      at={at}
      of={2}
      stop={HOME}
      ring={at === 1 ? ['[data-guide="hand-in"]'] : []}
      instruction={at === 1 ? <ByScreen phone={`Everything is ticked. Tap ${press}.`} laptop={`Everything is ticked. Press ${press}.`} /> : financeInUse ? "Handed in. Finance would see them now." : "Handed in."}
    >
      {financeInUse ? <HandIn data={data} practice={practice} /> : <CreatePdf data={data} sendsTo={["office@example.org"]} practice={practice} />}
      <PracticePlus />
      {sheet}
    </PracticeFrame>
  );
}

const SCREENS: Record<PracticeStep, (props: ScreenProps) => ReactNode> = { receipt: ReceiptScreen, trip: TripScreen, "hand-in": HandInScreen };

const ENDS: Record<PracticeStep, { title: string; words: string; real: string; href: string }> = {
  receipt: { title: "That’s a receipt", words: "It was only practice: nothing was saved. With a real one, take the photo right at the counter.", real: "Add a real receipt", href: "/receipts" },
  trip: { title: "That’s a trip", words: "It was only practice: nothing was saved. Log a real one the day you drive, while you remember it.", real: "Log a real trip", href: "/receipts/mileage/new" },
  "hand-in": { title: "That’s handing in", words: "It was only practice: nothing was sent. With real ones, finance sees them right away and pays you back.", real: "Go to your receipts", href: "/receipts" },
};

function Finished({ step, next, kept, financeInUse }: { step: PracticeStep; next: Next; kept: boolean; financeInUse: boolean }) {
  const end = step === "hand-in" && !financeInUse ? { ...ENDS[step], words: "It was only practice: nothing was sent. With real ones, the PDF opens or goes to the office, and they’re marked handed in." } : ENDS[step];
  const router = useRouter();
  const [closed, setClosed] = useState(false);
  return (
    <Dialog
      open={!closed}
      // Escape is "stop here".
      onClose={() => {
        setClosed(true);
        router.push(HOME);
      }}
      title={end.title}
      testId="practice-done"
      icon={
        <span aria-hidden="true" className="mb-3 grid size-11 place-items-center rounded-full bg-success-bg text-success-text">
          <Check size={22} />
        </span>
      }
    >
      <p className="text-base">{end.words}</p>
      {kept ? null : (
        <p role="alert" className="mt-2 text-sm font-semibold text-warning-text">
          We couldn’t note that you did this step. It will still show as to do.
        </p>
      )}
      <div className="mt-5 flex flex-col gap-2.5">
        <Link href={next?.href ?? HOME} prefetch={false} className={`${darkButton} min-h-12 w-full`}>
          {next ? `Next: ${next.title.charAt(0).toLowerCase()}${next.title.slice(1)}` : "Finish"}
        </Link>
        <Link href={end.href} prefetch={false} className={`${plainButton} min-h-12 w-full`}>
          {end.real}
        </Link>
        {next ? (
          <Link href={HOME} prefetch={false} className={`${quietButton} w-full`}>
            Stop here
          </Link>
        ) : null}
      </div>
    </Dialog>
  );
}
