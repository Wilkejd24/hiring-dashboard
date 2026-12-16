"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "@/app/ui/icons";
import { RESULT_FILE_ACCEPT, RESULT_FILE_HINT } from "@/src/core/document-types";
import {
  ASSESSMENT_NOTES_MAX,
  assessmentField,
  assessmentFileField,
  assessmentKeys,
  assessmentLabel,
  assessmentSlot,
  CLIFTON_THEMES,
  CLIFTON_TOP,
  DISC_STYLES,
  ENNEAGRAM_TYPES,
  OTHER_NAME_MAX,
  OTHER_RESULT_MAX,
  WORKING_GENIUS_GROUP_LABELS,
  WORKING_GENIUS_GROUPS,
  WORKING_GENIUS_PER_GROUP,
  WORKING_GENIUS_TYPES,
  type AssessmentKey,
  type DiscStyle,
  type WorkingGeniusGroup,
} from "@/src/hiring/assessments";

/**
 * E04-REQ-25, 34, 35 (PRD D2): the five optional assessments' fields, one
 * component for the application form, the assessments step on `/my` and the
 * staff Record dialog (AD-E4-6). Field names stay `a_<key>_<field>`
 * (`src/hiring/assessments.ts`), so a plain FormData carries them and the
 * server checks are unchanged.
 *
 * Look (UX assessments review, 2026-12-16): a card per assessment with a
 * badge, a one-line "what this is" and an "Added" state with a short summary;
 * Enneagram and DISC are tap-to-pick chips, Working Genius is two picks per
 * group, CliftonStrengths is five ranked picks that hide themes already
 * chosen. Every control is at least 44px tall (E04-REQ-14).
 */

const control =
  "block min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand aria-[invalid=true]:border-danger-solid";
const fileControl =
  "block min-h-11 w-full rounded-(--radius) border border-border-strong bg-surface px-2 py-2 text-base text-text file:mr-3 file:min-h-9 file:rounded-(--radius) file:border file:border-border-strong file:bg-surface-subtle file:px-3 file:text-sm file:font-semibold";
const labelClass = "mb-1 block text-sm font-semibold";
/** A pick chip: a visually hidden radio or checkbox (the `peer`) with a styled face. */
const chipFace =
  "flex min-h-11 w-full cursor-pointer select-none items-center justify-center gap-1.5 rounded-(--radius) border border-border-strong bg-surface px-3 py-1.5 text-center text-base font-semibold text-text transition-colors duration-[120ms] hover:bg-surface-subtle peer-checked:border-accent peer-checked:bg-accent-soft peer-checked:text-accent-soft-text peer-checked:shadow-[inset_0_0_0_1px_var(--accent)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-disabled:cursor-not-allowed peer-disabled:opacity-40 peer-disabled:hover:bg-surface";

const ABOUT: Record<AssessmentKey, string> = {
  enneagram: "Nine personality types, often with a wing.",
  disc: "Four behaviour styles: D, I, S and C.",
  working_genius: "Six kinds of work: your geniuses, competencies and frustrations.",
  clifton_strengths: `Your top ${CLIFTON_TOP} of 34 talent themes.`,
  other: "Any other assessment you'd like to share.",
};

/** Badge text and tint pair (DESIGN.md avatar tints, `--avatar-N-*`) per assessment. */
const BADGE: Record<AssessmentKey, { text: string; className: string }> = {
  enneagram: { text: "9", className: "bg-(--avatar-1-bg) text-(--avatar-1-text)" },
  disc: { text: "DI", className: "bg-(--avatar-2-bg) text-(--avatar-2-text)" },
  working_genius: { text: "WG", className: "bg-(--avatar-3-bg) text-(--avatar-3-text)" },
  clifton_strengths: { text: "CS", className: "bg-(--avatar-4-bg) text-(--avatar-4-text)" },
  other: { text: "+", className: "bg-(--avatar-5-bg) text-(--avatar-5-text)" },
};

const DISC_WORDS: Record<DiscStyle, string> = { D: "Dominance", I: "Influence", S: "Steadiness", C: "Conscientiousness" };

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 border-l-4 border-danger-solid pl-2 text-sm font-semibold text-text">
      {message}
    </p>
  );
}

type Props = {
  /** Prefix for element ids, unique on the page. */
  idPrefix: string;
  /** Field messages keyed by field (or list) name. */
  errors: Record<string, string>;
  /** Starting values by field name (a draft on `/my`, the staff Correct dialog). */
  defaults?: Record<string, string>;
  /** Offer a result file per assessment (not in the staff dialog). */
  withFiles?: boolean;
  /** Offer the Notes field. Applicants don't see it (hiring manager, 2026-12-16); the staff dialog keeps it. */
  withNotes?: boolean;
};

/** A starting value as text: a draft comes from localStorage and may hold anything. */
const text = (value: unknown) => (typeof value === "string" ? value : "");

/** The values of a list field's numbered slots, in slot order. */
function slotValues(values: Record<string, string>, key: AssessmentKey, list: string): string[] {
  const prefix = `${assessmentField(key, list)}_`;
  return Object.keys(values)
    .filter((k) => k.startsWith(prefix) && /^[1-9][0-9]?$/.test(k.slice(prefix.length)))
    .sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length)))
    .map((k) => text(values[k]))
    .filter((v) => v !== "");
}

/** What the fields of one assessment hold, for the pickers and the "Added" summary. */
type Picks = {
  type: string;
  wing: string;
  primary: string;
  secondary: string;
  wg: Record<WorkingGeniusGroup, string[]>;
  themes: string[];
  name: string;
  result: string;
  notes: string;
  file: boolean;
};

function initialPicks(key: AssessmentKey, d: Record<string, string>): Picks {
  const v = (field: string) => text(d[assessmentField(key, field)]);
  // A draft saved by the earlier form may hold what these pickers can't show: keep only what they can.
  const themes = slotValues(d, key, "themes").filter((t, i, all) => all.indexOf(t) === i);
  const type = v("type");
  const wing = v("wing");
  const primary = v("primary");
  const secondary = v("secondary");
  const t = Number(type);
  const wingFits = t >= 1 && t <= 9 && [t === 1 ? 9 : t - 1, t === 9 ? 1 : t + 1].includes(Number(wing));
  return {
    type,
    wing: wingFits ? wing : "",
    primary,
    secondary: secondary && secondary !== primary ? secondary : "",
    wg: {
      geniuses: key === "working_genius" ? slotValues(d, key, "geniuses") : [],
      competencies: key === "working_genius" ? slotValues(d, key, "competencies") : [],
      frustrations: key === "working_genius" ? slotValues(d, key, "frustrations") : [],
    },
    themes: Array.from({ length: CLIFTON_TOP }, (_, i) => themes[i] ?? ""),
    name: v("name"),
    result: v("result"),
    notes: v("notes"),
    file: false,
  };
}

/** A short line for a filled-in assessment, or null when nothing is filled in. */
function summaryOf(key: AssessmentKey, p: Picks): string | null {
  let main = "";
  switch (key) {
    case "enneagram":
      if (p.type) main = p.wing ? `Type ${p.type}, wing ${p.wing}` : `Type ${p.type}`;
      break;
    case "disc":
      if (p.primary) main = p.secondary ? `${p.primary} / ${p.secondary}` : p.primary;
      break;
    case "working_genius": {
      const first = WORKING_GENIUS_GROUPS.find((g) => p.wg[g].length > 0);
      if (first) main = first === "geniuses" ? `Geniuses: ${p.wg.geniuses.join(", ")}` : `${WORKING_GENIUS_GROUP_LABELS[first]}: ${p.wg[first].join(", ")}`;
      break;
    }
    case "clifton_strengths": {
      const chosen = p.themes.filter(Boolean);
      if (chosen.length > 0) main = chosen.length > 2 ? `${chosen.slice(0, 2).join(", ")} +${chosen.length - 2}` : chosen.join(", ");
      break;
    }
    case "other":
      if (p.name && (p.result || p.notes || p.file)) main = p.name;
      break;
  }
  if (main) return main;
  // "Other" needs its name before it counts (the server asks for it).
  if (key === "other") return null;
  if (p.file) return "File attached";
  if (p.notes.trim()) return "Note added";
  return null;
}

/** One chip of a radio group or a checkbox set. */
function Chip({
  type,
  id,
  name,
  value,
  checked,
  disabled,
  onChange,
  children,
  label,
  invalid,
}: {
  type: "radio" | "checkbox";
  id: string;
  name: string;
  value: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
  /** The accessible name, when the face shows something shorter. */
  label?: string;
  invalid?: boolean;
}) {
  return (
    <div className="relative">
      <input
        id={id}
        type={type}
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        aria-invalid={invalid ? true : undefined}
        aria-label={label}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <label htmlFor={id} className={chipFace}>
        {children}
      </label>
    </div>
  );
}

/** The fields of one assessment, without a frame. `onPicks` reports what is filled in (for the card's summary). */
export function OneAssessment({
  assessment,
  idPrefix,
  errors,
  defaults = {},
  withFiles = false,
  withNotes = true,
  onPicks,
}: Props & { assessment: AssessmentKey; onPicks?: (summary: string | null) => void }) {
  const id = (field: string) => `${idPrefix}-${assessment}-${field}`;
  const name = (field: string) => assessmentField(assessment, field);
  const err = (field: string) => errors[name(field)];
  const errId = (field: string) => `${id(field)}-error`;
  // Without the Notes field, a drafted note is not shown or sent, so it must not count as "Added" either.
  const [p, setP] = useState<Picks>(() => ({ ...initialPicks(assessment, defaults), ...(withNotes ? {} : { notes: "" }) }));
  const update = (patch: Partial<Picks>) => setP((prev) => ({ ...prev, ...patch }));
  const root = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const first = useRef(true);

  useEffect(() => {
    onPicks?.(summaryOf(assessment, p));
    // After a change made by a button (Clear) or a reset that a click implied, tell the form so a draft
    // writer listening to `input` (on /my) saves what is now shown.
    if (first.current) first.current = false;
    else root.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [assessment, p, onPicks]);

  function clearAll() {
    if (fileInput.current) fileInput.current.value = "";
    setP(initialPicks(assessment, {}));
  }
  const filled = summaryOf(assessment, p) !== null || p.name !== "" || p.result !== "" || p.notes !== "";

  let body: React.ReactNode = null;
  switch (assessment) {
    case "enneagram": {
      const type = Number(p.type);
      const wings = type >= 1 && type <= 9 ? [type === 1 ? 9 : type - 1, type === 9 ? 1 : type + 1] : [];
      body = (
        <div className="flex flex-col gap-4">
          <fieldset className="m-0 min-w-0 border-0 p-0" aria-describedby={err("type") ? errId("type") : undefined}>
            <legend className={labelClass}>Type</legend>
            <div className="grid grid-cols-5 gap-2 min-[480px]:grid-cols-9">
              {ENNEAGRAM_TYPES.map((t) => (
                <Chip
                  key={t}
                  type="radio"
                  id={`${id("type")}-${t}`}
                  name={name("type")}
                  value={String(t)}
                  checked={p.type === String(t)}
                  invalid={Boolean(err("type"))}
                  label={`Type ${t}`}
                  onChange={() => update({ type: String(t), wing: "" })}
                >
                  {t}
                </Chip>
              ))}
            </div>
            <FieldError id={errId("type")} message={err("type")} />
          </fieldset>
          <fieldset className="m-0 min-w-0 border-0 p-0" aria-describedby={err("wing") ? errId("wing") : `${id("wing")}-hint`}>
            <legend className={labelClass}>
              Wing <span className="font-normal text-text-muted">(optional)</span>
            </legend>
            {wings.length === 0 ? (
              <p id={`${id("wing")}-hint`} className="text-sm text-text-muted">
                Choose your type first. A wing is one of the two types next to it.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2 min-[480px]:max-w-sm">
                {wings.map((w) => (
                  <Chip
                    key={w}
                    type="radio"
                    id={`${id("wing")}-${w}`}
                    name={name("wing")}
                    value={String(w)}
                    checked={p.wing === String(w)}
                    invalid={Boolean(err("wing"))}
                    onChange={() => update({ wing: String(w) })}
                  >
                    {p.type}w{w}
                  </Chip>
                ))}
                <Chip type="radio" id={`${id("wing")}-none`} name={name("wing")} value="" checked={p.wing === ""} invalid={Boolean(err("wing"))} onChange={() => update({ wing: "" })}>
                  None
                </Chip>
              </div>
            )}
            {wings.length > 0 ? (
              <p id={`${id("wing")}-hint`} className="sr-only">
                A wing is one of the two types next to yours.
              </p>
            ) : null}
            <FieldError id={errId("wing")} message={err("wing")} />
          </fieldset>
        </div>
      );
      break;
    }
    case "disc":
      body = (
        <div className="flex flex-col gap-4">
          {(["primary", "secondary"] as const).map((field) => (
            <fieldset key={field} className="m-0 min-w-0 border-0 p-0" aria-describedby={err(field) ? errId(field) : undefined}>
              <legend className={labelClass}>
                {field === "primary" ? "Primary style" : "Secondary style"}
                {field === "secondary" ? <span className="font-normal text-text-muted"> (optional)</span> : null}
              </legend>
              <div className="grid grid-cols-2 gap-2 min-[560px]:grid-cols-4">
                {DISC_STYLES.map((s) => (
                  <Chip
                    key={s}
                    type="radio"
                    id={`${id(field)}-${s}`}
                    name={name(field)}
                    value={s}
                    checked={p[field] === s}
                    disabled={field === "secondary" && (!p.primary || p.primary === s)}
                    invalid={Boolean(err(field))}
                    label={`${s} (${DISC_WORDS[s]})`}
                    onChange={() => (field === "primary" ? update({ primary: s, secondary: p.secondary === s ? "" : p.secondary }) : update({ secondary: s }))}
                  >
                    <span className="flex flex-col leading-tight">
                      <span className="text-lg">{s}</span>
                      <span className="text-xs font-semibold">{DISC_WORDS[s]}</span>
                    </span>
                  </Chip>
                ))}
              </div>
              {field === "secondary" && !p.primary ? <p className="mt-1 text-sm text-text-muted">Choose your primary style first.</p> : null}
              {field === "secondary" && p.secondary ? (
                <button type="button" className="mt-1 min-h-11 text-sm font-semibold text-accent underline-offset-4 hover:underline" onClick={() => update({ secondary: "" })}>
                  Clear secondary style
                </button>
              ) : null}
              <FieldError id={errId(field)} message={err(field)} />
            </fieldset>
          ))}
        </div>
      );
      break;
    case "working_genius": {
      const groupOf = (t: string) => WORKING_GENIUS_GROUPS.find((g) => p.wg[g].includes(t));
      body = (
        <div className="flex flex-col gap-4">
          {WORKING_GENIUS_GROUPS.map((group) => {
            const picked = p.wg[group];
            return (
              <fieldset key={group} className="m-0 min-w-0 border-0 p-0" aria-describedby={err(group) ? errId(group) : `${id(group)}-hint`}>
                <legend className={labelClass}>{WORKING_GENIUS_GROUP_LABELS[group]}</legend>
                <p id={`${id(group)}-hint`} className="-mt-0.5 mb-1.5 text-sm text-text-muted">
                  Pick up to {WORKING_GENIUS_PER_GROUP}.{" "}
                  <span className="tabular-nums">
                    {picked.length} of {WORKING_GENIUS_PER_GROUP} chosen
                  </span>
                </p>
                <div className="grid grid-cols-2 gap-2 min-[560px]:grid-cols-3">
                  {WORKING_GENIUS_TYPES.map((t, i) => {
                    const on = picked.includes(t);
                    const elsewhere = groupOf(t);
                    const blocked = !on && (picked.length >= WORKING_GENIUS_PER_GROUP || (elsewhere !== undefined && elsewhere !== group));
                    return (
                      <Chip
                        key={t}
                        type="checkbox"
                        id={`${id(group)}-${i + 1}`}
                        // One slot per type: the server reads every numbered slot and keeps at most two.
                        name={assessmentSlot(assessment, group, i + 1)}
                        value={t}
                        checked={on}
                        disabled={blocked}
                        invalid={Boolean(err(group))}
                        label={elsewhere && elsewhere !== group ? `${t} (already one of your ${WORKING_GENIUS_GROUP_LABELS[elsewhere].toLowerCase()})` : t}
                        onChange={(checked) =>
                          update({ wg: { ...p.wg, [group]: checked ? WORKING_GENIUS_TYPES.filter((x) => x === t || picked.includes(x)) : picked.filter((x) => x !== t) } })
                        }
                      >
                        {on ? <Check size={16} /> : null}
                        {t}
                      </Chip>
                    );
                  })}
                </div>
                <FieldError id={errId(group)} message={err(group)} />
              </fieldset>
            );
          })}
        </div>
      );
      break;
    }
    case "clifton_strengths":
      body = (
        <fieldset className="m-0 min-w-0 border-0 p-0" aria-describedby={err("themes") ? errId("themes") : undefined}>
          <legend className={labelClass}>Your top {CLIFTON_TOP} themes, in order</legend>
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {p.themes.map((value, i) => {
              const slot = assessmentSlot(assessment, "themes", i + 1);
              const taken = new Set(p.themes.filter((t, j) => t && j !== i));
              return (
                <li key={slot} className="grid grid-cols-[2rem_1fr] items-center gap-2">
                  <label
                    htmlFor={`${id("themes")}-${i + 1}`}
                    className={`flex size-8 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${value ? "bg-accent-soft text-accent-soft-text" : "bg-surface-sunken text-text-muted"}`}
                  >
                    <span className="sr-only">Theme </span>
                    {i + 1}
                  </label>
                  <select
                    id={`${id("themes")}-${i + 1}`}
                    name={slot}
                    value={value}
                    onChange={(e) => update({ themes: p.themes.map((t, j) => (j === i ? e.target.value : t)) })}
                    className={`${control} ui-select`}
                    aria-invalid={err("themes") ? true : undefined}
                  >
                    <option value="">{i === 0 ? "Choose your top theme" : `Choose theme ${i + 1}`}</option>
                    {CLIFTON_THEMES.filter((t) => !taken.has(t)).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </li>
              );
            })}
          </ol>
          <FieldError id={errId("themes")} message={err("themes")} />
        </fieldset>
      );
      break;
    case "other":
      body = (
        <div className="flex flex-col gap-3">
          <div>
            <label htmlFor={id("name")} className={labelClass}>
              Assessment name
            </label>
            <input
              id={id("name")}
              name={name("name")}
              type="text"
              maxLength={OTHER_NAME_MAX}
              value={p.name}
              onChange={(e) => update({ name: e.target.value })}
              placeholder="For example, Myers-Briggs"
              className={control}
              aria-invalid={err("name") ? true : undefined}
              aria-describedby={err("name") ? errId("name") : undefined}
            />
            <FieldError id={errId("name")} message={err("name")} />
          </div>
          <div>
            <label htmlFor={id("result")} className={labelClass}>
              Result
            </label>
            <textarea
              id={id("result")}
              name={name("result")}
              rows={2}
              maxLength={OTHER_RESULT_MAX}
              value={p.result}
              onChange={(e) => update({ result: e.target.value })}
              className={control}
              aria-invalid={err("result") ? true : undefined}
              aria-describedby={err("result") ? errId("result") : undefined}
            />
            <FieldError id={errId("result")} message={err("result")} />
          </div>
        </div>
      );
      break;
  }

  const fileErr = errors[assessmentFileField(assessment)];
  return (
    <div ref={root} className="flex flex-col gap-4" data-testid={`assessment-fields-${assessment}`}>
      {body}
      {withFiles ? (
        <div className="rounded-(--radius) bg-surface-subtle px-3 py-2.5">
          <label htmlFor={id("file")} className={labelClass}>
            Result file <span className="font-normal text-text-muted">(optional)</span>
          </label>
          <p id={`${id("file")}-hint`} className="mb-2 text-sm text-text-muted">
            Or upload your report. {RESULT_FILE_HINT}.
          </p>
          <input
            id={id("file")}
            name={assessmentFileField(assessment)}
            ref={fileInput}
            type="file"
            accept={RESULT_FILE_ACCEPT}
            className={fileControl}
            onChange={(e) => update({ file: (e.target.files?.length ?? 0) > 0 })}
            aria-invalid={fileErr ? true : undefined}
            aria-describedby={[`${id("file")}-hint`, fileErr ? `${id("file")}-error` : null].filter(Boolean).join(" ")}
          />
          <FieldError id={`${id("file")}-error`} message={fileErr} />
        </div>
      ) : null}
      {withNotes ? (
        <div>
          <label htmlFor={id("notes")} className={labelClass}>
            Notes <span className="font-normal text-text-muted">(optional)</span>
          </label>
          <textarea
            id={id("notes")}
            name={name("notes")}
            rows={2}
            maxLength={ASSESSMENT_NOTES_MAX}
            value={p.notes}
            onChange={(e) => update({ notes: e.target.value })}
            className={control}
            aria-invalid={err("notes") ? true : undefined}
            aria-describedby={err("notes") ? errId("notes") : undefined}
          />
          <FieldError id={errId("notes")} message={err("notes")} />
        </div>
      ) : null}
      {filled ? (
        <div>
          <button type="button" onClick={clearAll} className="min-h-11 text-sm font-semibold text-accent underline-offset-4 hover:underline">
            Clear {assessmentLabel(assessment)}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** True when any message belongs to the assessment (so its section opens). */
const hasError = (errors: Record<string, string>, key: AssessmentKey) => Object.keys(errors).some((k) => k.startsWith(`a_${key}_`));
/** True when a starting value belongs to the assessment (so its section opens). */
const hasDefault = (defaults: Record<string, string>, key: AssessmentKey) => Object.entries(defaults).some(([k, v]) => k.startsWith(`a_${key}_`) && v !== "");

const NO_DEFAULTS: Record<string, string> = {};

/** One assessment as a card: badge, name, "what this is" or its summary, and an Added chip. */
function AssessmentCard({ assessment, ...props }: Props & { assessment: AssessmentKey }) {
  const { errors } = props;
  const defaults = props.defaults ?? NO_DEFAULTS;
  const [summary, setSummary] = useState<string | null>(null);
  const ref = useRef<HTMLDetailsElement>(null);
  const invalid = hasError(errors, assessment);
  // Opened by a message (after a refused submit) or by restored values; the applicant can close it again.
  useEffect(() => {
    if ((invalid || hasDefault(defaults, assessment)) && ref.current) ref.current.open = true;
  }, [invalid, defaults, assessment]);
  const badge = BADGE[assessment];
  const label = assessmentLabel(assessment);
  return (
    <details
      ref={ref}
      className={`group rounded-(--radius-lg) border bg-surface shadow-card ${invalid ? "border-danger-solid" : summary ? "border-accent/40" : "border-border"}`}
      data-testid={`assessment-${assessment}`}
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-(--radius-lg) px-3 py-2.5 hover:bg-surface-subtle [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-(--radius) text-sm font-bold ${badge.className}`}>
          {badge.text}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold text-text" data-testid="assessment-name">
            {label}
          </span>
          <span className={`line-clamp-2 break-words text-sm ${summary ? "font-semibold text-accent-soft-text" : "text-text-muted"}`} data-testid="assessment-summary">
            {summary ?? ABOUT[assessment]}
          </span>
        </span>
        {summary ? (
          <span className="inline-flex h-[22px] shrink-0 items-center gap-1 rounded-full bg-success-bg px-2 text-xs font-semibold text-success-text">
            <Check size={12} />
            Added
          </span>
        ) : (
          <span className="shrink-0 text-sm font-semibold text-accent group-open:hidden">Add</span>
        )}
        <ChevronDown size={16} className="shrink-0 text-text-faint transition-transform duration-[120ms] group-open:rotate-180" />
      </summary>
      <div className="border-t border-divider px-3 pb-4 pt-3">
        <OneAssessment {...props} assessment={assessment} onPicks={setSummary} />
      </div>
    </details>
  );
}

/** All five, each in its own collapsible card (closed until opened, or opened by a message or a restored value). */
export function AssessmentFields(props: Props) {
  return (
    <div className="flex flex-col gap-2">
      {assessmentKeys.map((key) => (
        <AssessmentCard key={key} {...props} assessment={key} />
      ))}
    </div>
  );
}

/** The posted text fields of the assessments in a form (for drafts and the staff action). */
export function assessmentValues(form: HTMLFormElement): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of new FormData(form).entries()) {
    if (typeof value === "string" && key.startsWith("a_") && value !== "") out[key] = value;
  }
  return out;
}

/** Drops empty file inputs from a FormData (a browser posts an empty file for each one left blank). */
export function dropEmptyFiles(data: FormData): void {
  for (const key of [...new Set(data.keys())]) {
    const value = data.get(key);
    if (value instanceof File && value.size === 0 && value.name === "") data.delete(key);
  }
}
