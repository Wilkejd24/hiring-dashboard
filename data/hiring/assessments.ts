/**
 * The fixed set of assessments (PRD D2, hiring manager 2026-12-15; AD-E4-6,
 * AD-E4-7): Enneagram, DISC, Working Genius, CliftonStrengths and "Other",
 * the same for every role and all optional. The shapes here and the checks in
 * `assessment-form.ts` are shared by the application form, the assessments step
 * on `/my`, the staff Record dialog and the server. Pure: no database, safe in
 * client components.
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
