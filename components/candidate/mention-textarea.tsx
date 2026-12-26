"use client";

import { useEffect, useId, useRef, useState } from "react";
import { matchPeople, mentionQuery, type Mentionable } from "@/data/hiring/mention-text";
import { inputClass } from "@/components/controls/styles";

const MAX_SHOWN = 6;

/**
 * Epic 16 story 7: a note field where "@" offers the staff who may see the
 * role. Focus stays in the field: arrows move, Enter or Tab picks, Escape
 * closes (without closing a dialog around it), and a tap picks on a phone.
 * The list sits under the field, so nothing floats over the keyboard.
 */
export function MentionTextarea({
  id,
  value,
  onChange,
  onPick,
  people,
  rows,
  autoFocus,
  placeholder,
  invalid,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onPick: (userId: string) => void;
  people: readonly Mentionable[];
  rows: number;
  autoFocus?: boolean;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const nextCaret = useRef<number | null>(null);
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [closedAt, setClosedAt] = useState<number | null>(null);
  const [choice, setChoice] = useState({ key: "", index: 0 });
  const listId = useId();
  const hintId = useId();

  const typing = focused ? mentionQuery(value, caret) : null;
  const matches = typing && typing.start !== closedAt ? matchPeople(people, typing.query).slice(0, MAX_SHOWN) : [];
  const open = matches.length > 0;
  const key = typing ? `${typing.start}:${typing.query}` : "";
  const active = choice.key === key ? Math.min(choice.index, matches.length - 1) : 0;

  useEffect(() => {
    if (nextCaret.current === null) return;
    ref.current?.setSelectionRange(nextCaret.current, nextCaret.current);
    nextCaret.current = null;
  }, [value]);

  function pick(person: Mentionable) {
    if (!typing) return;
    const inserted = `@${person.name} `;
    const at = typing.start + inserted.length;
    nextCaret.current = at;
    setCaret(at);
    setClosedAt(typing.start);
    onPick(person.userId);
    onChange(value.slice(0, typing.start) + inserted + value.slice(caret));
    ref.current?.focus();
  }

  const track = () => setCaret(ref.current?.selectionStart ?? 0);

  return (
    <div>
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        value={value}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={(e) => {
          const at = e.target.selectionStart;
          // A new "@" opens again, also where a list was closed before.
          if (mentionQuery(e.target.value, at)?.query === "") setClosedAt(null);
          setCaret(at);
          onChange(e.target.value);
        }}
        onSelect={track}
        onFocus={() => {
          setFocused(true);
          track();
        }}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (!open || e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const step = e.key === "ArrowDown" ? 1 : -1;
            setChoice({ key, index: (active + step + matches.length) % matches.length });
          } else if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
            e.preventDefault();
            pick(matches[active]);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setClosedAt(typing!.start);
          }
        }}
        aria-autocomplete="list"
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={[hintId, describedBy].filter(Boolean).join(" ")}
        className={inputClass}
      />
      <p id={hintId} className="mt-1 text-[13px] text-text-muted">
        Type @ to mention someone.
      </p>
      <span role="status" className="sr-only">
        {open ? `${matches.length} ${matches.length === 1 ? "person" : "people"} to mention. ${matches[active].name}. Use the arrows, then Enter.` : ""}
      </span>
      {open ? (
        <ul id={listId} role="listbox" aria-label="People to mention" className="m-0 mt-1 max-h-60 list-none overflow-y-auto rounded-(--radius) border border-border-strong bg-surface p-1" data-testid="mention-list">
          {matches.map((p, i) => (
            <li
              key={p.userId}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // Keeps focus (and a phone's keyboard) in the field.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
              className={`flex min-h-9 cursor-pointer items-center rounded-(--radius) px-2 text-base break-words max-[759px]:min-h-11 ${i === active ? "bg-accent-soft text-accent-soft-text" : "hover:bg-surface-subtle"}`}
            >
              {p.name}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
