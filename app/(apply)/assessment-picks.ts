// What one assessment's fields hold: the starting picks from saved values, and the short summary of them.

import {
  assessmentField,
  CLIFTON_TOP,
  WORKING_GENIUS_GROUP_LABELS,
  WORKING_GENIUS_GROUPS,
  type AssessmentKey,
  type WorkingGeniusGroup,
} from "@/data/hiring/assessments";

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
export type Picks = {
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

export function initialPicks(key: AssessmentKey, d: Record<string, string>): Picks {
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
export function summaryOf(key: AssessmentKey, p: Picks): string | null {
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
