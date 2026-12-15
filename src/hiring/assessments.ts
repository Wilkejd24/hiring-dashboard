/**
 * The fixed set of assessments (PRD D2, hiring manager 2026-12-15; AD-E4-6,
 * AD-E4-7): Enneagram, DISC, Working Genius, CliftonStrengths and "Other",
 * the same for every role and all optional. One module for the shapes and the
 * checks, shared by the application form, the assessments step on `/my`, the
 * staff Record dialog and the server. Pure: no database, safe in client
 * components.
 *
 * Form fields are named `a_<key>_<field>`; a list field takes numbered slots
 * (`a_working_genius_geniuses_1`, `_2`, …) and every posted slot counts, so
 * a third genius is refused rather than dropped. A result file is
 * `a_<key>_file`. Field messages are keyed by the field (or list) name.
 */

export const assessmentKeys = ["enneagram", "disc", "working_genius", "clifton_strengths", "other"] as const;
export type AssessmentKey = (typeof assessmentKeys)[number];

const ASSESSMENT_LABELS: Record<AssessmentKey, string> = {
  enneagram: "Enneagram",
  disc: "DISC",
  working_genius: "Working Genius",
  clifton_strengths: "CliftonStrengths",
  other: "Other",
};
export function assessmentLabel(key: AssessmentKey): string {
  return ASSESSMENT_LABELS[key];
}
export function isAssessmentKey(value: unknown): value is AssessmentKey {
  return typeof value === "string" && (assessmentKeys as readonly string[]).includes(value);
}

/** Result sources (`assessment_result.source`). */
export const assessmentSources = ["form", "step", "staff"] as const;
export type AssessmentSource = (typeof assessmentSources)[number];

export const ENNEAGRAM_TYPES = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export const DISC_STYLES = ["D", "I", "S", "C"] as const;
export type DiscStyle = (typeof DISC_STYLES)[number];
export const DISC_LABELS: Record<DiscStyle, string> = { D: "D (Dominance)", I: "I (Influence)", S: "S (Steadiness)", C: "C (Conscientiousness)" };

/** The six Working Genius types. */
export const WORKING_GENIUS_TYPES = ["Wonder", "Invention", "Discernment", "Galvanizing", "Enablement", "Tenacity"] as const;
export const WORKING_GENIUS_GROUPS = ["geniuses", "competencies", "frustrations"] as const;
export type WorkingGeniusGroup = (typeof WORKING_GENIUS_GROUPS)[number];
export const WORKING_GENIUS_GROUP_LABELS: Record<WorkingGeniusGroup, string> = {
  geniuses: "Working geniuses",
  competencies: "Working competencies",
  frustrations: "Working frustrations",
};
export const WORKING_GENIUS_PER_GROUP = 2;

/** The 34 CliftonStrengths themes. */
export const CLIFTON_THEMES = [
  "Achiever",
  "Activator",
  "Adaptability",
  "Analytical",
  "Arranger",
  "Belief",
  "Command",
  "Communication",
  "Competition",
  "Connectedness",
  "Consistency",
  "Context",
  "Deliberative",
  "Developer",
  "Discipline",
  "Empathy",
  "Focus",
  "Futuristic",
  "Harmony",
  "Ideation",
  "Includer",
  "Individualization",
  "Input",
  "Intellection",
  "Learner",
  "Maximizer",
  "Positivity",
  "Relator",
  "Responsibility",
  "Restorative",
  "Self-Assurance",
  "Significance",
  "Strategic",
  "Woo",
] as const;
export const CLIFTON_TOP = 5;

export const OTHER_NAME_MAX = 80;
export const OTHER_RESULT_MAX = 500;
export const ASSESSMENT_NOTES_MAX = 2000;

/** What `assessment_result.fields` holds, by assessment. Every field is optional. */
export type EnneagramFields = { type?: number; wing?: number };
export type DiscFields = { primary?: DiscStyle; secondary?: DiscStyle };
export type WorkingGeniusFields = { geniuses?: string[]; competencies?: string[]; frustrations?: string[] };
export type CliftonFields = { themes?: string[] };
export type OtherFields = { result?: string };
export type AssessmentFields = EnneagramFields | DiscFields | WorkingGeniusFields | CliftonFields | OtherFields;

/** One checked result, ready to store. */
export type CheckedAssessment = {
  assessment: AssessmentKey;
  /** "Other" only: its name. */
  otherName: string | null;
  fields: AssessmentFields;
  notes: string | null;
  /** True when a result file came with it (checked and stored by the caller). */
  hasFile: boolean;
};

/** The field name for one assessment field: `a_<key>_<field>`. */
export const assessmentField = (key: AssessmentKey, field: string) => `a_${key}_${field}`;
/** A numbered slot of a list field: `a_<key>_<list>_<n>` (n from 1). */
export const assessmentSlot = (key: AssessmentKey, list: string, n: number) => `a_${key}_${list}_${n}`;
/** The result file's field name: `a_<key>_file`. */
export const assessmentFileField = (key: AssessmentKey) => assessmentField(key, "file");
/** Every posted field of the assessments: text fields and files alike. */
export const ASSESSMENT_FIELD = /^a_(enneagram|disc|working_genius|clifton_strengths|other)_[a-z]+(_[1-9][0-9]?)?$/;
/** At most this many assessment text fields in one request; more is refused (400). */
export const MAX_ASSESSMENT_FIELDS = 60;
export const TOO_MANY_ASSESSMENT_FIELDS = "Too many assessment fields.";
/** One result file per assessment. */
export const MAX_RESULT_FILES = assessmentKeys.length;

const clean = (value: unknown) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "");
const tooLong = (max: number) => `Keep this under ${(max + 1).toLocaleString("en-US")} characters.`;

/** Every non-empty value of a list field's numbered slots, in slot order. */
function slots(raw: Record<string, string>, key: AssessmentKey, list: string): string[] {
  const prefix = `${assessmentField(key, list)}_`;
  return Object.keys(raw)
    .filter((k) => k.startsWith(prefix) && /^[1-9][0-9]?$/.test(k.slice(prefix.length)))
    .sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length)))
    .map((k) => clean(raw[k]))
    .filter((v) => v !== "");
}

/** True when a list's filled slots skip a number (1, 3, 5): ranks would be renumbered silently. */
function hasGaps(raw: Record<string, string>, key: AssessmentKey, list: string): boolean {
  const prefix = `${assessmentField(key, list)}_`;
  const filled = Object.keys(raw)
    .filter((k) => k.startsWith(prefix) && /^[1-9][0-9]?$/.test(k.slice(prefix.length)) && clean(raw[k]) !== "")
    .map((k) => Number(k.slice(prefix.length)));
  return filled.some((n) => n > filled.length);
}

/** Enneagram wings are the types either side (9 and 1 are neighbours). */
export function isAdjacentWing(type: number, wing: number): boolean {
  const next = type === 9 ? 1 : type + 1;
  const previous = type === 1 ? 9 : type - 1;
  return wing === next || wing === previous;
}

function checkOne(
  key: AssessmentKey,
  raw: Record<string, string>,
  hasFile: boolean,
  fields: Record<string, string>,
): CheckedAssessment | null {
  const f = (name: string) => clean(raw[assessmentField(key, name)]);
  const set = (name: string, message: string) => {
    fields[assessmentField(key, name)] ??= message;
  };
  const notesRaw = f("notes");
  if (notesRaw.length > ASSESSMENT_NOTES_MAX) set("notes", tooLong(ASSESSMENT_NOTES_MAX));
  const notes = notesRaw || null;
  let out: AssessmentFields = {};
  let otherName: string | null = null;

  switch (key) {
    case "enneagram": {
      const typeText = f("type");
      const wingText = f("wing");
      const type = typeText === "" ? undefined : Number(typeText);
      const wing = wingText === "" ? undefined : Number(wingText);
      const valid = (n: number | undefined) => n === undefined || (Number.isInteger(n) && n >= 1 && n <= 9);
      if (!valid(type)) set("type", "Choose a type from 1 to 9.");
      if (!valid(wing)) set("wing", "Choose a wing from 1 to 9.");
      else if (wing !== undefined && type === undefined) set("wing", "Choose the type before its wing.");
      else if (wing !== undefined && valid(type) && type !== undefined && !isAdjacentWing(type, wing)) {
        set("wing", `A wing is a type next to ${type}: ${type === 1 ? 9 : type - 1} or ${type === 9 ? 1 : type + 1}.`);
      }
      out = { ...(type !== undefined ? { type } : {}), ...(wing !== undefined ? { wing } : {}) };
      break;
    }
    case "disc": {
      const primary = f("primary");
      const secondary = f("secondary");
      const valid = (s: string) => s === "" || (DISC_STYLES as readonly string[]).includes(s);
      if (!valid(primary)) set("primary", "Choose D, I, S or C.");
      if (!valid(secondary)) set("secondary", "Choose D, I, S or C.");
      else if (secondary && !primary) set("secondary", "Choose the primary style first.");
      else if (secondary && secondary === primary) set("secondary", "Choose a secondary style different from the primary.");
      out = { ...(primary ? { primary: primary as DiscStyle } : {}), ...(secondary ? { secondary: secondary as DiscStyle } : {}) };
      break;
    }
    case "working_genius": {
      const seen = new Map<string, WorkingGeniusGroup>();
      const groups: WorkingGeniusFields = {};
      for (const group of WORKING_GENIUS_GROUPS) {
        const values = slots(raw, key, group);
        if (values.some((v) => !(WORKING_GENIUS_TYPES as readonly string[]).includes(v))) set(group, "Choose from the six Working Genius types.");
        else if (values.length > WORKING_GENIUS_PER_GROUP) set(group, `Choose at most ${WORKING_GENIUS_PER_GROUP}.`);
        else if (new Set(values).size !== values.length) set(group, "Choose each type once.");
        else {
          const clash = values.find((v) => seen.has(v));
          if (clash) set(group, `${clash} is already one of your ${WORKING_GENIUS_GROUP_LABELS[seen.get(clash)!].toLowerCase()}.`);
        }
        for (const v of values) if (!seen.has(v)) seen.set(v, group);
        if (values.length > 0) groups[group] = values;
      }
      out = groups;
      break;
    }
    case "clifton_strengths": {
      const themes = slots(raw, key, "themes");
      if (themes.some((t) => !(CLIFTON_THEMES as readonly string[]).includes(t))) set("themes", "Choose from the 34 CliftonStrengths themes.");
      else if (themes.length > CLIFTON_TOP) set("themes", `Choose at most your top ${CLIFTON_TOP}.`);
      else if (new Set(themes).size !== themes.length) set("themes", "Choose each theme once.");
      else if (hasGaps(raw, key, "themes")) set("themes", "Fill in the themes in order, without gaps.");
      out = themes.length > 0 ? { themes } : {};
      break;
    }
    case "other": {
      const name = f("name");
      const result = f("result");
      if (name.length > OTHER_NAME_MAX) set("name", tooLong(OTHER_NAME_MAX));
      if (result.length > OTHER_RESULT_MAX) set("result", tooLong(OTHER_RESULT_MAX));
      otherName = name || null;
      out = result ? { result } : {};
      const counts = Boolean(result || notes || hasFile);
      if (counts && !name) set("name", "Name the assessment.");
      else if (name && !counts) set("result", "Add the result, notes or a file for this assessment.");
      break;
    }
  }

  const hasField = Object.keys(out).length > 0;
  // A result with no field, no file and no notes is not stored.
  if (!hasField && !notes && !hasFile) return null;
  return { assessment: key, otherName, fields: out, notes, hasFile };
}

/**
 * E04-REQ-34 (D2): checks the posted assessment fields (`a_<key>_<field>`)
 * and which assessments came with a result file. Every assessment and field is
 * optional; one with nothing filled in, no notes and no file is skipped.
 * `only` limits the check to one assessment (the staff dialog). Field
 * messages are keyed by field name.
 */
export function checkAssessments(
  raw: Record<string, string>,
  files: ReadonlySet<AssessmentKey> = new Set(),
  only?: AssessmentKey,
): { ok: true; results: CheckedAssessment[] } | { ok: false; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const results: CheckedAssessment[] = [];
  for (const key of only ? [only] : assessmentKeys) {
    const checked = checkOne(key, raw, files.has(key), fields);
    if (checked) results.push(checked);
  }
  return Object.keys(fields).length > 0 ? { ok: false, fields } : { ok: true, results };
}

/** The form fields of a stored result, so a dialog can start from it (staff Correct). */
export function assessmentFormValues(assessment: AssessmentKey, otherName: string | null, fields: AssessmentFields, notes: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  const put = (name: string, value: string | number | undefined) => {
    if (value !== undefined && value !== "") out[assessmentField(assessment, name)] = String(value);
  };
  const putList = (list: string, values: string[] | undefined) => values?.forEach((v, i) => (out[assessmentSlot(assessment, list, i + 1)] = v));
  switch (assessment) {
    case "enneagram": {
      const e = fields as EnneagramFields;
      put("type", e.type);
      put("wing", e.wing);
      break;
    }
    case "disc": {
      const d = fields as DiscFields;
      put("primary", d.primary);
      put("secondary", d.secondary);
      break;
    }
    case "working_genius": {
      const w = fields as WorkingGeniusFields;
      for (const g of WORKING_GENIUS_GROUPS) putList(g, w[g]);
      break;
    }
    case "clifton_strengths":
      putList("themes", (fields as CliftonFields).themes);
      break;
    case "other":
      put("name", otherName ?? undefined);
      put("result", (fields as OtherFields).result);
      break;
  }
  put("notes", notes ?? undefined);
  return out;
}

/** One line for a result, as staff and the applicant read it: "4 wing 5", "D / I", "Achiever, Learner". Plain text. */
export function assessmentSummary(assessment: AssessmentKey, fields: AssessmentFields): string {
  switch (assessment) {
    case "enneagram": {
      const e = fields as EnneagramFields;
      if (e.type === undefined) return "";
      return e.wing !== undefined ? `${e.type} wing ${e.wing}` : String(e.type);
    }
    case "disc": {
      const d = fields as DiscFields;
      return [d.primary, d.secondary].filter(Boolean).join(" / ");
    }
    case "working_genius": {
      const w = fields as WorkingGeniusFields;
      return WORKING_GENIUS_GROUPS.filter((g) => w[g]?.length)
        .map((g) => `${WORKING_GENIUS_GROUP_LABELS[g]}: ${w[g]!.join(", ")}`)
        .join("; ");
    }
    case "clifton_strengths":
      return ((fields as CliftonFields).themes ?? []).join(", ");
    case "other":
      return (fields as OtherFields).result ?? "";
  }
}

/** The name a result shows under: the assessment's label, or the "Other" assessment's own name. */
export function assessmentTitle(assessment: AssessmentKey, otherName: string | null): string {
  return assessment === "other" && otherName ? otherName : assessmentLabel(assessment);
}
