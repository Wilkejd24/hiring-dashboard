"use client";

import { useRef, useState, useTransition } from "react";
import { EmailInput } from "@/components/controls/contact-inputs";
import { ClipboardCheck, X } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { button, iconButton, input, link, select, textarea } from "@/components/controls/styles";
import { NEW_PERSON_ACCESS, type FullAccess } from "@/data/identity/permissions";
import { Dialog } from "@/components/dialogs/dialog";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { addPeopleAction } from "../actions";
import { FormError } from "../fields";
import { levelIndex, MODULE_LEVELS, withLevel } from "../module-levels";
import { readPasted } from "./paste";

type Row = { key: number; name: string; email: string; access: FullAccess };

const FAILED = "Couldn’t add them. Check your connection and try again.";
const COLUMNS = "min-[1100px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1.15fr)_minmax(0,.95fr)_minmax(0,1fr)_minmax(0,1.1fr)_36px]";
const blank = (row: Row) => !row.name.trim() && !row.email.trim();

const UNSAVED = "Discard your unsaved list of people?";

export function AddPeople() {
  const next = useRef(1);
  const fresh = (name = "", email = ""): Row => ({ key: next.current++, name, email, access: NEW_PERSON_ACCESS });
  const [rows, setRows] = useState<Row[]>([{ key: 0, name: "", email: "", access: NEW_PERSON_ACCESS }]);
  /** Keyed by row, so removing a row never moves a message to someone else. */
  const [wrong, setWrong] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState("");
  /** Story 19.24: ticked at the start, and again for the next people. */
  const [welcome, setWelcome] = useState(true);
  const [pasting, setPasting] = useState(false);
  const [pending, start] = useTransition();
  const people = rows.filter((r) => !blank(r));
  useUnsavedGuard(people.length > 0 && !pending, UNSAVED);

  /** There is always one empty row at the end to type in. */
  const keep = (list: Row[]) => setRows(list.length && blank(list.at(-1)!) ? list : [...list, fresh()]);
  const change = (key: number, patch: Partial<Row>) => {
    setAdded("");
    keep(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };
  const setMessage = (key: number, message: string | null) =>
    setWrong((all) => {
      const rest = Object.fromEntries(Object.entries(all).filter(([at]) => at !== `${key}.email`));
      return message ? { ...rest, [`${key}.email`]: message } : rest;
    });

  const submit = () =>
    start(async () => {
      setError(null);
      const sent = people;
      const result = await addPeopleAction(sent.map(({ name, email, access }) => ({ name: name.trim() || undefined, email, access })), welcome).catch(() => null);
      if (result?.ok) {
        setWrong({});
        setRows([fresh()]);
        const { names, notEmailed } = result.data;
        const emailed = !welcome
          ? ""
          : notEmailed.length === 0
            ? names.length === 1
              ? " The welcome email is on its way."
              : " Their welcome emails are on their way."
            : ` The welcome email could not be sent to ${notEmailed.join(", ")}. To try again, open their name in the list and press “Send it”.`;
        setAdded(`${names.length === 1 ? `Added ${names[0]}.` : `Added ${names.length} people.`}${emailed}`);
        setWelcome(true);
        return;
      }
      setWrong(
        Object.fromEntries(
          Object.entries(result?.error.fields ?? {}).map(([at, message]) => {
            const [place, field] = at.split(".");
            return [`${sent[Number(place)]?.key}.${field}`, message];
          }),
        ),
      );
      setError(result ? `${result.error.message} Nobody was added.` : FAILED);
    });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1">
          <h1>Add people</h1>
          <p className="text-sm text-text-muted">Everyone starts with their own receipts, and can view and ask in Communications. Change anyone before you add them.</p>
        </div>
        <button type="button" className={button({ variant: "secondary" })} onClick={() => setPasting(true)}>
          <ClipboardCheck size={16} />
          Paste a list
        </button>
      </div>
      <form
        noValidate
        className="overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div aria-hidden="true" className={`hidden gap-2.5 bg-surface-subtle px-5 py-2.5 text-[13px] font-semibold text-text-muted min-[1100px]:grid ${COLUMNS}`}>
          <span>Name</span>
          <span>Email</span>
          {MODULE_LEVELS.map((m) => (
            <span key={m.key}>{m.title}</span>
          ))}
        </div>
        <fieldset disabled={pending} className="m-0 min-w-0 border-0 p-0">
        <legend className="sr-only">People to add</legend>
        <ul className="m-0 list-none divide-y divide-border p-0 min-[1100px]:divide-divider min-[1100px]:border-t min-[1100px]:border-divider">
          {rows.map((row, i) => {
            const empty = blank(row);
            const who = row.name.trim() || row.email.trim() || `person ${i + 1}`;
            const messages = [wrong[`${row.key}.name`], wrong[`${row.key}.email`], wrong[`${row.key}.access`]].filter(Boolean);
            const errorId = `row-${row.key}-error`;
            return (
              <li key={row.key} data-testid="new-person" className={`grid grid-cols-2 items-center gap-2.5 px-4 py-3.5 min-[1100px]:px-5 min-[1100px]:py-2.5 ${COLUMNS}`}>
                <div className="max-[1099px]:col-span-2 max-[1099px]:flex max-[1099px]:gap-2">
                  <input
                    type="text"
                    aria-label="Name"
                    placeholder="Name"
                    autoComplete="off"
                    value={row.name}
                    onChange={(e) => change(row.key, { name: e.target.value })}
                    aria-invalid={wrong[`${row.key}.name`] ? true : undefined}
                    className={input}
                  />
                  {empty ? null : <Remove who={who} className="min-[1100px]:hidden!" onClick={() => keep(rows.filter((r) => r.key !== row.key))} />}
                </div>
                <div className="max-[1099px]:col-span-2">
                  <EmailInput
                    aria-label="Email"
                    placeholder="Email"
                    autoComplete="off"
                    value={row.email}
                    onValueChange={(email) => change(row.key, { email })}
                    onCheck={(message) => setMessage(row.key, empty ? null : message)}
                    required={!empty}
                    aria-invalid={wrong[`${row.key}.email`] ? true : undefined}
                    aria-describedby={messages.length ? errorId : undefined}
                    className={input}
                  />
                </div>
                {empty ? (
                  <p className="text-[13px] font-medium text-text-muted max-[1099px]:col-span-2 min-[1100px]:col-span-5">Type the next person here</p>
                ) : (
                  <>
                    {MODULE_LEVELS.map((m) => {
                      const at = levelIndex(m, row.access);
                      return (
                        <label key={m.key} className="flex min-w-0 flex-col gap-1">
                          <span className="text-[13px] font-semibold text-text-muted min-[1100px]:sr-only">{m.title}</span>
                          <select value={m.levels[at]!.value} onChange={(e) => change(row.key, { access: withLevel(row.access, m, e.target.value) })} className={`${select} ${at ? "" : "text-text-muted"}`}>
                            {m.levels.map((l) => (
                              <option key={l.value} value={l.value}>
                                {l.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    })}
                    <Remove who={who} className="max-[1099px]:hidden!" onClick={() => keep(rows.filter((r) => r.key !== row.key))} />
                  </>
                )}
                {messages.length ? (
                  <div id={errorId} className="col-span-full">
                    <FormError>{messages.join(" ")}</FormError>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        </fieldset>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-divider bg-surface-subtle px-5 py-3.5 max-[759px]:px-4">
          {error ? (
            <div className="w-full">
              <FormError>{error}</FormError>
            </div>
          ) : null}
          <button type="submit" disabled={pending || people.length === 0} className={`${button()} max-[759px]:w-full`}>
            {pending ? "Adding…" : people.length === 0 ? "Add people" : `${welcome ? "Add and email" : "Add"} ${people.length === 1 ? "1 person" : `${people.length} people`}`}
          </button>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={welcome} disabled={pending} onChange={(e) => setWelcome(e.target.checked)} className="size-5 shrink-0 accent-(--accent)" />
            Email them how to sign in
          </label>
        </div>
      </form>
      <p role="status" className="text-base">
        {added ? (
          <>
            {added}{" "}
            <Link href="/settings/users" className={link}>
              See everyone
            </Link>
          </>
        ) : null}
      </p>
      <Dialog open={pasting} onClose={() => setPasting(false)} title="Paste a list">
        <PasteList
          onCancel={() => setPasting(false)}
          onUse={(pasted) => {
            const have = new Set(people.map((r) => r.email.trim().toLowerCase()));
            setAdded("");
            keep([...people, ...pasted.filter((p) => !have.has(p.email)).map((p) => fresh(p.name, p.email))]);
            setPasting(false);
          }}
        />
      </Dialog>
    </>
  );
}

function Remove({ who, className, onClick }: { who: string; className: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={`Remove ${who}`} onClick={onClick} className={`${iconButton({ variant: "ghost" })} shrink-0 ${className}`}>
      <X size={16} />
    </button>
  );
}

function PasteList({ onUse, onCancel }: { onUse: (people: { name: string; email: string }[]) => void; onCancel: () => void }) {
  const [text, setText] = useState("");
  const { people, unread } = readPasted(text);
  useUnsavedGuard(text.trim() !== "", UNSAVED);
  return (
    <div className="flex flex-col gap-3">
      <label htmlFor="paste-list" className="text-sm">
        One person on each line, with their name and email. Copying two columns from a sheet works too.
      </label>
      <textarea id="paste-list" rows={8} value={text} onChange={(e) => setText(e.target.value)} className={textarea} />
      <p role="status" className="text-[13px] font-medium text-text-muted">
        {unread.length ? `${unread.length === 1 ? "1 line has" : `${unread.length} lines have`} no email address and will be left out: ${unread.slice(0, 3).join("; ")}${unread.length > 3 ? "…" : ""}` : ""}
      </p>
      <div className="flex flex-wrap justify-end gap-2.5">
        <button type="button" className={button({ variant: "secondary" })} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" disabled={people.length === 0} className={button()} onClick={() => onUse(people)}>
          {people.length === 0 ? "Use this list" : people.length === 1 ? "Use 1 person" : `Use ${people.length} people`}
        </button>
      </div>
    </div>
  );
}
